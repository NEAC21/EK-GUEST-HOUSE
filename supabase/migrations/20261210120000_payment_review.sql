-- Task A2: when verify.et cannot confirm a payment, the admin approves it by hand.
-- Safe to re-run.

-- New booking status: the guest sent payment details and the guest house is checking them.
alter table bookings drop constraint if exists bookings_status_check;
alter table bookings add constraint bookings_status_check
  check (status in ('pending','payment_review','confirmed','checked_in','checked_out','cancelled','expired','blocked'));

-- One row per "please check this payment by hand". Only one can be open per booking.
create table if not exists payment_reviews (
  id uuid primary key default gen_random_uuid(),
  booking_id uuid not null references bookings(id) on delete cascade,
  bank text not null,
  reference text not null,
  extra text,
  reason text not null,                 -- 'verify_unavailable' (automatic) or 'guest_request'
  verify_reason text,                   -- what verify.et or our checks said
  note text,                            -- message from the guest
  photo_path text,                      -- receipt photo in the private 'receipts' bucket
  state text not null default 'open' check (state in ('open','approved','rejected')),
  decided_by uuid,
  decided_by_name text,
  decided_at timestamptz,
  decision_note text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index if not exists payment_reviews_one_open on payment_reviews (booking_id) where state = 'open';
create index if not exists payment_reviews_state on payment_reviews (state, created_at);
alter table payment_reviews enable row level security;

-- Private bucket for receipt photos (never public; the admin gets short-lived links).
insert into storage.buckets (id, name, public) values ('receipts', 'receipts', false) on conflict (id) do nothing;

-- A room under review is held until hold_expires_at, like a pending one.
create or replace function is_room_busy(p_room uuid, p_in date, p_out date, p_except uuid)
returns boolean language sql stable as $$
  select exists (
    select 1 from bookings b
    where b.room_id = p_room
      and b.id is distinct from p_except
      and b.check_in < p_out and b.check_out > p_in
      and (b.status in ('confirmed','checked_in','blocked')
           or (b.status in ('pending','payment_review') and b.hold_expires_at > now()))
  );
$$;

-- Same as before, but a booking under review can also be confirmed.
create or replace function confirm_booking(p_ref text, p_pay_ref text, p_method text)
returns bookings language plpgsql as $$
declare b bookings;
begin
  perform pg_advisory_xact_lock(7001);
  select * into b from bookings where reference = p_ref for update;
  if not found then raise exception 'NOT_FOUND'; end if;
  if b.status not in ('pending','expired','payment_review') then return b; end if;
  if is_room_busy(b.room_id, b.check_in, b.check_out, b.id) then
    update bookings set status = 'cancelled', cancelled_at = now(), refund_amount = total,
      refund_status = 'due', payment_reference = p_pay_ref, payment_method = p_method,
      notes = coalesce(notes || ' | ', '') || 'Paid after hold expired; room no longer free'
      where id = b.id returning * into b;
    return b;
  end if;
  update bookings set status = 'confirmed', hold_expires_at = null,
    payment_reference = p_pay_ref, payment_method = p_method
    where id = b.id returning * into b;
  return b;
end $$;

-- Guest sent payment details: hold the room while the admin checks.
-- A booking whose hold ended is only moved to review if its room is still free.
create or replace function start_payment_review(p_ref text, p_hold_until timestamptz)
returns bookings language plpgsql as $$
declare b bookings;
begin
  perform pg_advisory_xact_lock(7001);
  select * into b from bookings where reference = p_ref for update;
  if not found then raise exception 'NOT_FOUND'; end if;
  if b.status = 'payment_review' then
    update bookings set hold_expires_at = greatest(coalesce(hold_expires_at, now()), p_hold_until) where id = b.id returning * into b;
  elsif b.status = 'pending' then
    update bookings set status = 'payment_review', hold_expires_at = p_hold_until where id = b.id returning * into b;
  elsif b.status = 'expired' and not is_room_busy(b.room_id, b.check_in, b.check_out, b.id) then
    update bookings set status = 'payment_review', hold_expires_at = p_hold_until where id = b.id returning * into b;
  end if;
  return b;
end $$;

-- Admin rejected the payment. Either cancel the booking, or give the guest a new
-- short hold to try again (only if the room is still free; otherwise it expires).
create or replace function reject_payment_review(p_ref text, p_cancel boolean, p_hold_minutes int)
returns bookings language plpgsql as $$
declare b bookings;
begin
  perform pg_advisory_xact_lock(7001);
  select * into b from bookings where reference = p_ref for update;
  if not found then raise exception 'NOT_FOUND'; end if;
  if b.status not in ('payment_review','pending','expired') then return b; end if;
  if p_cancel then
    update bookings set status = 'cancelled', cancelled_at = now(), hold_expires_at = null where id = b.id returning * into b;
  elsif is_room_busy(b.room_id, b.check_in, b.check_out, b.id) then
    update bookings set status = 'expired' where id = b.id returning * into b;
  else
    update bookings set status = 'pending', hold_expires_at = now() + make_interval(mins => p_hold_minutes) where id = b.id returning * into b;
  end if;
  return b;
end $$;
