-- Task A: payments through verify.et (receipt checks) instead of Chapa.
-- Safe to re-run: every statement uses "if not exists" / "or replace".

-- verify.et API keys. The key itself is stored encrypted (AES-256-GCM) by the server.
-- Each key has its own credit counter that starts at `quota` (200) and resets
-- 30 days after the key's first use.
create table if not exists verify_keys (
  id uuid primary key default gen_random_uuid(),
  label text not null,
  key_enc text not null,
  key_last4 text not null,
  position int not null default 0,
  quota int not null default 200 check (quota >= 0),
  remaining int not null default 200 check (remaining >= 0),
  cycle_started_at timestamptz,
  active boolean not null default true,
  last_error text,
  last_used_at timestamptz,
  created_at timestamptz not null default now()
);

-- One row per finished verify.et request. The request id is unique, so a request
-- can never use up a credit twice.
create table if not exists verify_log (
  request_id text primary key,
  key_id uuid references verify_keys(id) on delete set null,
  booking_id uuid references bookings(id) on delete set null,
  bank text,
  outcome text,
  created_at timestamptz not null default now()
);

-- Every payment attempt by a guest (used to limit guessing and to audit).
create table if not exists payment_attempts (
  id uuid primary key default gen_random_uuid(),
  booking_id uuid not null references bookings(id) on delete cascade,
  bank text,
  reference text,
  outcome text not null,
  reason text,
  created_at timestamptz not null default now()
);
create index if not exists payment_attempts_booking on payment_attempts (booking_id);

-- A receipt that was accepted. A receipt can be used for one booking only.
create table if not exists payment_receipts (
  id uuid primary key default gen_random_uuid(),
  booking_id uuid not null references bookings(id) on delete restrict,
  bank text not null,
  reference text not null,
  verify_request_id text,
  amount numeric(12,2),
  currency text,
  receiver_account text,
  receipt_time timestamptz,
  created_at timestamptz not null default now()
);
create unique index if not exists payment_receipts_unique on payment_receipts (bank, lower(reference));
create index if not exists payment_receipts_booking on payment_receipts (booking_id);

alter table verify_keys enable row level security;
alter table verify_log enable row level security;
alter table payment_attempts enable row level security;
alter table payment_receipts enable row level security;

-- Resets any key whose 30-day cycle (counted from its first use) is over.
create or replace function refresh_verify_keys() returns void language plpgsql as $$
begin
  update verify_keys set remaining = quota, cycle_started_at = null
    where cycle_started_at is not null and cycle_started_at + interval '30 days' <= now();
end $$;

-- Picks the first active key (in the admin's order) that still has credits.
-- One lock, so two requests cannot both claim the same key at the same moment.
-- Returns a row of NULLs when no key has credits left.
create or replace function take_verify_key() returns verify_keys language plpgsql as $$
declare k verify_keys;
begin
  perform pg_advisory_xact_lock(7002);
  perform refresh_verify_keys();
  select * into k from verify_keys where active and remaining > 0 order by position, created_at limit 1;
  if not found then return null; end if;
  update verify_keys set cycle_started_at = coalesce(cycle_started_at, now()), last_used_at = now()
    where id = k.id returning * into k;
  return k;
end $$;

-- Counts one finished request against its key (once per request id).
-- Returns {"counted": bool, "total_left": int}.
create or replace function complete_verify_request(p_request text, p_key uuid, p_booking uuid, p_bank text, p_outcome text)
returns jsonb language plpgsql as $$
declare n int; total int;
begin
  perform pg_advisory_xact_lock(7002);
  insert into verify_log (request_id, key_id, booking_id, bank, outcome)
    values (p_request, p_key, p_booking, p_bank, p_outcome) on conflict (request_id) do nothing;
  get diagnostics n = row_count;
  if n = 1 then update verify_keys set remaining = greatest(remaining - 1, 0) where id = p_key; end if;
  select coalesce(sum(remaining), 0) into total from verify_keys where active;
  return jsonb_build_object('counted', n = 1, 'total_left', total);
end $$;

-- Marks a key as used up (402) or unusable (bad key / no permission).
create or replace function mark_verify_key(p_key uuid, p_reason text, p_disable boolean)
returns void language plpgsql as $$
begin
  perform pg_advisory_xact_lock(7002);
  if p_disable then
    update verify_keys set active = false, last_error = p_reason where id = p_key;
  else
    update verify_keys set remaining = 0, last_error = p_reason where id = p_key;
  end if;
end $$;
