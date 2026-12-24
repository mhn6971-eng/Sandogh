create table if not exists public.fund_state_history (
  id bigserial primary key,
  revision integer not null,
  occurred_at timestamptz not null default now(),
  actor_user_id uuid,
  actor_role text,
  actor_name text,
  data jsonb not null,
  unique (revision)
);
alter table public.fund_state_history enable row level security;
