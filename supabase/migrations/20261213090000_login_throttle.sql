-- Slows down password guessing on the staff sign-in page. Safe to re-run.
create table if not exists login_attempts (
  id uuid primary key default gen_random_uuid(),
  email text not null,
  ip text,
  created_at timestamptz not null default now()
);
create index if not exists login_attempts_email on login_attempts (email, created_at);
create index if not exists login_attempts_ip on login_attempts (ip, created_at);
alter table login_attempts enable row level security;
