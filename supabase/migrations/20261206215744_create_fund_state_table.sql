create table if not exists public.fund_state (
  id integer primary key default 1,
  revision bigint not null default 0,
  data jsonb not null,
  updated_at timestamptz not null default now()
);
alter table public.fund_state enable row level security;
