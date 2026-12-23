-- سرور یدک و پشتیبان خودکار: هر ۵ دقیقه تابع standby-push نسخهٔ صندوق را به Cloudflare می‌فرستد.
-- هیچ کلیدی در مخزن نیست: رمز cron همین‌جا و کلید امضا در اولین اجرای تابع ساخته می‌شود و از پایگاه داده بیرون نمی‌رود.
-- هش رمز اعضا هم بیرون نمی‌رود؛ فقط salt و sha256(هش) فرستاده می‌شود.
create extension if not exists pg_cron;
create extension if not exists pg_net;

create schema if not exists private;
revoke all on schema private from public, anon, authenticated;

create table if not exists private.fund_standby (
  id smallint primary key default 1 check (id = 1),
  cron_secret text not null default encode(extensions.gen_random_bytes(32), 'hex'),
  signing_key jsonb,
  public_key text,
  last_try_at timestamptz,
  last_ok_at timestamptz,
  last_full_at timestamptz,
  last_error text,
  last_report jsonb
);
insert into private.fund_standby (id) values (1) on conflict do nothing;
alter table private.fund_standby enable row level security;
revoke all on private.fund_standby from public, anon, authenticated;

create or replace function public.fund_standby_config() returns jsonb
language sql security definer set search_path = '' as $$
  select jsonb_build_object('cronSecret', cron_secret, 'signingKey', signing_key) from private.fund_standby where id = 1
$$;

create or replace function public.fund_standby_set_key(p_private jsonb, p_public text) returns jsonb
language sql security definer set search_path = '' as $$
  update private.fund_standby set signing_key = p_private, public_key = p_public where id = 1 and signing_key is null;
  select signing_key from private.fund_standby where id = 1
$$;

create or replace function public.fund_standby_log(p_ok boolean, p_full boolean, p_error text, p_report jsonb) returns void
language sql security definer set search_path = '' as $$
  update private.fund_standby set
    last_try_at = now(),
    last_ok_at = case when p_ok then now() else last_ok_at end,
    last_full_at = case when p_ok and p_full then now() else last_full_at end,
    last_error = p_error,
    last_report = coalesce(p_report, last_report)
  where id = 1
$$;

create or replace function private.fund_standby_users() returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object(
    'username', upper(p.username),
    'role', p.role,
    'memberCode', upper(coalesce(p.member_code, '')),
    'mustChange', p.must_change_password,
    'salt', left(u.encrypted_password, 29),
    'verifier', encode(sha256(convert_to(u.encrypted_password, 'UTF8')), 'hex')
  ) order by p.username), '[]'::jsonb)
  from public.fund_user_profiles p
  join auth.users u on u.id = p.user_id
  where p.is_active and u.encrypted_password like '$2_$__$%' and (u.banned_until is null or u.banned_until < now())
$$;

create or replace function public.fund_standby_fingerprint() returns text
language sql stable security definer set search_path = '' as $$
  select md5('v1|' || s.revision || '|' || s.updated_at || '|' || private.fund_standby_users()::text)
  from public.fund_state s where s.id = 1
$$;

create or replace function public.fund_standby_export() returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'fingerprint', public.fund_standby_fingerprint(),
    'revision', s.revision,
    'data', s.data - 'accounts',
    'users', private.fund_standby_users()
  )
  from public.fund_state s where s.id = 1
$$;

create or replace function private.fund_standby_tick() returns void
language sql security definer set search_path = '' as $$
  select net.http_post(
    url := 'https://eetqijxiskgyagqtsmcp.supabase.co/functions/v1/standby-push',
    headers := jsonb_build_object('content-type', 'application/json', 'x-standby-secret', cron_secret),
    body := '{}'::jsonb,
    timeout_milliseconds := 40000
  ) from private.fund_standby where id = 1
$$;

revoke all on function
  public.fund_standby_config(), public.fund_standby_set_key(jsonb, text), public.fund_standby_log(boolean, boolean, text, jsonb),
  public.fund_standby_fingerprint(), public.fund_standby_export(), private.fund_standby_users(), private.fund_standby_tick()
from public, anon, authenticated;
grant execute on function
  public.fund_standby_config(), public.fund_standby_set_key(jsonb, text), public.fund_standby_log(boolean, boolean, text, jsonb),
  public.fund_standby_fingerprint(), public.fund_standby_export()
to service_role;

select cron.schedule('fund-standby-push', '*/5 * * * *', 'select private.fund_standby_tick()');
select cron.schedule('fund-standby-cleanup', '20 23 * * *', $$delete from cron.job_run_details where end_time < now() - interval '7 days'$$);
