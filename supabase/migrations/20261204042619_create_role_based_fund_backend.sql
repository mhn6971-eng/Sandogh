begin;

-- Private helper schema; not exposed through the public REST API.
create schema if not exists app_private;
revoke all on schema app_private from public, anon, authenticated;
grant usage on schema app_private to authenticated;

create table public.fund_members (
  member_code text primary key check (member_code = upper(member_code) and member_code ~ '^[A-Z][A-Z0-9_-]{0,15}$'),
  full_name text not null check (length(btrim(full_name)) > 0),
  shares smallint not null check (shares > 0),
  is_active boolean not null default true,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Never store a member's national ID here. Username is the in-app membership code.
create table public.fund_user_profiles (
  user_id uuid primary key references auth.users(id) on delete cascade,
  username text not null unique check (username = upper(username) and username ~ '^[A-Z][A-Z0-9_-]{0,31}$'),
  role text not null check (role in ('manager', 'accountant', 'member')),
  member_code text references public.fund_members(member_code) on update cascade on delete restrict,
  is_active boolean not null default true,
  must_change_password boolean not null default true,
  auth_valid_after timestamptz not null default 'epoch'::timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint fund_user_profiles_role_member_link check (
    (role = 'member' and member_code is not null and username = member_code)
    or (role in ('manager', 'accountant') and member_code is null)
  )
);
create unique index fund_user_profiles_one_account_per_member
  on public.fund_user_profiles(member_code) where role = 'member';

create table public.fund_contribution_declarations (
  id uuid primary key default gen_random_uuid(),
  member_code text not null references public.fund_members(member_code) on update cascade on delete restrict,
  period_key text not null check (period_key ~ '^(through-)?[0-9]{4}-(0[1-9]|1[0-2])$'),
  period_label text not null,
  due_amount bigint not null check (due_amount >= 0),
  announced_amount bigint not null check (announced_amount >= 0),
  status text not null default 'announced' check (status in ('announced', 'reconciled')),
  note text not null default '',
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (member_code, period_key)
);
create index fund_contribution_declarations_member_period_idx
  on public.fund_contribution_declarations(member_code, period_key);

create table public.fund_contribution_receipts (
  id uuid primary key default gen_random_uuid(),
  member_code text not null references public.fund_members(member_code) on update cascade on delete restrict,
  period_key text not null check (period_key ~ '^(through-)?[0-9]{4}-(0[1-9]|1[0-2])$'),
  actual_date text not null check (actual_date ~ '^[0-9]{4}/(0[1-9]|1[0-2])/(0[1-9]|[12][0-9]|3[01])$'),
  amount bigint not null check (amount > 0),
  tracking_ref text,
  attachment_path text,
  note text not null default '',
  voided_at timestamptz,
  void_reason text,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index fund_contribution_receipts_member_date_idx
  on public.fund_contribution_receipts(member_code, actual_date);
create unique index fund_contribution_receipts_tracking_ref_unique
  on public.fund_contribution_receipts(lower(btrim(tracking_ref)))
  where tracking_ref is not null and btrim(tracking_ref) <> '';

create table public.fund_loans (
  id uuid primary key default gen_random_uuid(),
  loan_number text not null unique check (length(btrim(loan_number)) > 0),
  borrower_name text not null check (length(btrim(borrower_name)) > 0),
  borrower_type text not null check (borrower_type in ('member', 'non_member')),
  member_code text references public.fund_members(member_code) on update cascade on delete restrict,
  referrer_member_code text references public.fund_members(member_code) on update cascade on delete set null,
  principal bigint not null check (principal > 0),
  contractual_profit bigint not null check (contractual_profit >= 0),
  installment_count smallint not null check (installment_count between 1 and 120),
  transfer_date text not null check (transfer_date ~ '^[0-9]{4}/(0[1-9]|1[0-2])/(0[1-9]|[12][0-9]|3[01])$'),
  announced_paid_count smallint not null default 0 check (announced_paid_count >= 0 and announced_paid_count <= installment_count),
  note text not null default '',
  is_active boolean not null default true,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint fund_loans_borrower_member_link check (
    (borrower_type = 'member' and member_code is not null)
    or (borrower_type = 'non_member' and member_code is null)
  )
);
create index fund_loans_member_idx on public.fund_loans(member_code);

create table public.fund_installment_receipts (
  id uuid primary key default gen_random_uuid(),
  loan_id uuid not null references public.fund_loans(id) on update cascade on delete restrict,
  actual_date text not null check (actual_date ~ '^[0-9]{4}/(0[1-9]|1[0-2])/(0[1-9]|[12][0-9]|3[01])$'),
  amount bigint not null check (amount > 0),
  tracking_ref text,
  attachment_path text,
  note text not null default '',
  voided_at timestamptz,
  void_reason text,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index fund_installment_receipts_loan_date_idx
  on public.fund_installment_receipts(loan_id, actual_date);
create unique index fund_installment_receipts_tracking_ref_unique
  on public.fund_installment_receipts(lower(btrim(tracking_ref)))
  where tracking_ref is not null and btrim(tracking_ref) <> '';

create table public.fund_expenses (
  id uuid primary key default gen_random_uuid(),
  title text not null check (length(btrim(title)) > 0),
  actual_date text not null check (actual_date ~ '^[0-9]{4}/(0[1-9]|1[0-2])/(0[1-9]|[12][0-9]|3[01])$'),
  amount bigint not null check (amount > 0),
  included_in_baseline boolean not null,
  attachment_path text,
  note text not null default '',
  voided_at timestamptz,
  void_reason text,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index fund_expenses_actual_date_idx on public.fund_expenses(actual_date);

create table public.fund_planned_items (
  id uuid primary key default gen_random_uuid(),
  kind text not null check (kind in ('expense', 'loan')),
  period_key text not null check (period_key ~ '^[0-9]{4}-(0[1-9]|1[0-2])$'),
  amount bigint not null check (amount > 0),
  note text not null default '',
  is_voided boolean not null default false,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.fund_settings (
  id smallint primary key default 1 check (id = 1),
  monthly_per_share bigint not null check (monthly_per_share >= 0),
  base_per_share_through_aban bigint not null check (base_per_share_through_aban >= 0),
  total_shares smallint not null check (total_shares > 0),
  reported_account_balance bigint not null,
  account_balance_as_of_date text check (account_balance_as_of_date is null or account_balance_as_of_date ~ '^[0-9]{4}/(0[1-9]|1[0-2])/(0[1-9]|[12][0-9]|3[01])$'),
  account_balance_status text not null default 'announced_unreconciled' check (account_balance_status in ('announced_unreconciled', 'reconciled')),
  account_balance_note text not null default '',
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint fund_settings_reconciled_requires_date check (
    account_balance_status <> 'reconciled' or account_balance_as_of_date is not null
  )
);

create table public.fund_audit_log (
  id bigint generated always as identity primary key,
  actor_user_id uuid references auth.users(id) on delete set null,
  actor_role text,
  entity_table text not null,
  entity_id text,
  operation text not null check (operation in ('INSERT', 'UPDATE', 'DELETE')),
  old_data jsonb,
  new_data jsonb,
  occurred_at timestamptz not null default now()
);
create index fund_audit_log_occurred_at_idx on public.fund_audit_log(occurred_at desc);

create or replace function app_private.current_role()
returns text
language sql
stable
security definer
set search_path = ''
as $function$
  select p.role
  from public.fund_user_profiles p
  where p.user_id = (select auth.uid())
    and p.is_active
    and p.auth_valid_after <= pg_catalog.to_timestamp(
      coalesce(nullif((select auth.jwt() ->> 'iat'), '')::double precision, 0::double precision)
    )
  limit 1
$function$;

create or replace function app_private.current_member_code()
returns text
language sql
stable
security definer
set search_path = ''
as $function$
  select p.member_code
  from public.fund_user_profiles p
  where p.user_id = (select auth.uid())
    and p.role = 'member'
    and p.is_active
    and p.auth_valid_after <= pg_catalog.to_timestamp(
      coalesce(nullif((select auth.jwt() ->> 'iat'), '')::double precision, 0::double precision)
    )
  limit 1
$function$;

create or replace function app_private.can_access_fund()
returns boolean
language sql
stable
security definer
set search_path = ''
as $function$
  select app_private.current_role() is not null
    and not exists (
      select 1 from public.fund_user_profiles p
      where p.user_id = (select auth.uid()) and p.must_change_password
    )
$function$;

create or replace function app_private.can_read_member(p_member_code text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $function$
  select app_private.can_access_fund() and (
    app_private.current_role() in ('manager', 'accountant')
    or (app_private.current_role() = 'member' and p_member_code = app_private.current_member_code())
  )
$function$;

create or replace function app_private.can_read_loan(p_loan_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $function$
  select app_private.can_access_fund() and exists (
    select 1 from public.fund_loans l
    where l.id = p_loan_id
      and (
        app_private.current_role() in ('manager', 'accountant')
        or (app_private.current_role() = 'member' and l.member_code = app_private.current_member_code())
      )
  )
$function$;

revoke all on all functions in schema app_private from public, anon, authenticated;
grant execute on function app_private.current_role() to authenticated;
grant execute on function app_private.current_member_code() to authenticated;
grant execute on function app_private.can_access_fund() to authenticated;
grant execute on function app_private.can_read_member(text) to authenticated;
grant execute on function app_private.can_read_loan(uuid) to authenticated;

create or replace function app_private.set_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $function$
begin
  new.updated_at := pg_catalog.now();
  return new;
end;
$function$;

create or replace function app_private.stamp_created_by()
returns trigger
language plpgsql
set search_path = ''
as $function$
begin
  if tg_op = 'INSERT' then
    new.created_by := auth.uid();
  else
    new.created_by := old.created_by;
  end if;
  return new;
end;
$function$;

create or replace function app_private.audit_fund_change()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_old jsonb;
  v_new jsonb;
  v_row jsonb;
  v_entity_id text;
begin
  if tg_op in ('UPDATE', 'DELETE') then v_old := pg_catalog.to_jsonb(old); end if;
  if tg_op in ('INSERT', 'UPDATE') then v_new := pg_catalog.to_jsonb(new); v_row := v_new; else v_row := v_old; end if;
  v_entity_id := coalesce(v_row ->> 'id', v_row ->> 'member_code', v_row ->> 'loan_number', v_row ->> 'username');
  insert into public.fund_audit_log (actor_user_id, actor_role, entity_table, entity_id, operation, old_data, new_data)
  values (auth.uid(), app_private.current_role(), tg_table_name, v_entity_id, tg_op, v_old, v_new);
  if tg_op = 'DELETE' then return old; else return new; end if;
end;
$function$;

create or replace function app_private.enforce_installment_receipt_limit()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_contract_total bigint;
  v_existing_total bigint;
begin
  select l.principal + l.contractual_profit
    into v_contract_total
    from public.fund_loans l
    where l.id = new.loan_id
    for update;
  if not found then raise exception 'قرارداد وام پیدا نشد.'; end if;
  select coalesce(sum(r.amount), 0)::bigint
    into v_existing_total
    from public.fund_installment_receipts r
    where r.loan_id = new.loan_id
      and r.voided_at is null
      and r.id is distinct from new.id;
  if new.voided_at is null and v_existing_total + new.amount > v_contract_total then
    raise exception 'مجموع رسیدهای قسط از اصل و سود قرارداد بیشتر می‌شود.';
  end if;
  return new;
end;
$function$;

create or replace function app_private.prevent_contract_below_receipts()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_received_total bigint;
begin
  select coalesce(sum(r.amount), 0)::bigint
    into v_received_total
    from public.fund_installment_receipts r
    where r.loan_id = new.id and r.voided_at is null;
  if v_received_total > new.principal + new.contractual_profit then
    raise exception 'اصل و سود قرارداد نمی‌تواند از مجموع رسیدهای ثبت‌شده کمتر شود.';
  end if;
  return new;
end;
$function$;

revoke all on function app_private.set_updated_at() from public, anon, authenticated;
revoke all on function app_private.stamp_created_by() from public, anon, authenticated;
revoke all on function app_private.audit_fund_change() from public, anon, authenticated;
revoke all on function app_private.enforce_installment_receipt_limit() from public, anon, authenticated;
revoke all on function app_private.prevent_contract_below_receipts() from public, anon, authenticated;
-- Trigger functions are not exposed as API RPCs; grant execution so authenticated writes can invoke their table triggers.
grant execute on function app_private.set_updated_at() to authenticated;
grant execute on function app_private.stamp_created_by() to authenticated;
grant execute on function app_private.audit_fund_change() to authenticated;
grant execute on function app_private.enforce_installment_receipt_limit() to authenticated;
grant execute on function app_private.prevent_contract_below_receipts() to authenticated;

-- RLS helpers are granted only to signed-in users. Table access remains governed by policies below.
create or replace function app_private.is_staff_reader()
returns boolean
language sql stable security definer set search_path = ''
as $function$
  select app_private.can_access_fund() and app_private.current_role() in ('manager', 'accountant')
$function$;
revoke all on function app_private.is_staff_reader() from public, anon, authenticated;
grant execute on function app_private.is_staff_reader() to authenticated;

alter table public.fund_members enable row level security;
alter table public.fund_user_profiles enable row level security;
alter table public.fund_contribution_declarations enable row level security;
alter table public.fund_contribution_receipts enable row level security;
alter table public.fund_loans enable row level security;
alter table public.fund_installment_receipts enable row level security;
alter table public.fund_expenses enable row level security;
alter table public.fund_planned_items enable row level security;
alter table public.fund_settings enable row level security;
alter table public.fund_audit_log enable row level security;

create policy fund_members_read_scoped on public.fund_members
  for select to authenticated using (app_private.can_read_member(member_code));
create policy fund_members_manager_insert on public.fund_members
  for insert to authenticated with check (app_private.can_access_fund() and app_private.current_role() = 'manager');
create policy fund_members_manager_update on public.fund_members
  for update to authenticated using (app_private.can_access_fund() and app_private.current_role() = 'manager')
  with check (app_private.can_access_fund() and app_private.current_role() = 'manager');

create policy fund_profiles_read_scoped on public.fund_user_profiles
  for select to authenticated using (
    (user_id = auth.uid() and app_private.current_role() is not null)
    or app_private.is_staff_reader()
  );

create policy fund_contribution_declarations_read_scoped on public.fund_contribution_declarations
  for select to authenticated using (app_private.can_read_member(member_code));
create policy fund_contribution_declarations_staff_insert on public.fund_contribution_declarations
  for insert to authenticated with check (
    app_private.can_access_fund() and app_private.current_role() in ('manager', 'accountant')
  );
create policy fund_contribution_declarations_staff_update on public.fund_contribution_declarations
  for update to authenticated using (
    app_private.can_access_fund() and app_private.current_role() in ('manager', 'accountant')
  ) with check (
    app_private.can_access_fund() and app_private.current_role() in ('manager', 'accountant')
  );

create policy fund_contribution_receipts_read_scoped on public.fund_contribution_receipts
  for select to authenticated using (app_private.can_read_member(member_code));
create policy fund_contribution_receipts_staff_insert on public.fund_contribution_receipts
  for insert to authenticated with check (
    app_private.can_access_fund() and app_private.current_role() in ('manager', 'accountant')
  );
create policy fund_contribution_receipts_staff_update on public.fund_contribution_receipts
  for update to authenticated using (
    app_private.can_access_fund() and app_private.current_role() in ('manager', 'accountant')
  ) with check (
    app_private.can_access_fund() and app_private.current_role() in ('manager', 'accountant')
  );

create policy fund_loans_read_scoped on public.fund_loans
  for select to authenticated using (app_private.can_read_member(member_code));
create policy fund_loans_manager_insert on public.fund_loans
  for insert to authenticated with check (app_private.can_access_fund() and app_private.current_role() = 'manager');
create policy fund_loans_manager_update on public.fund_loans
  for update to authenticated using (app_private.can_access_fund() and app_private.current_role() = 'manager')
  with check (app_private.can_access_fund() and app_private.current_role() = 'manager');

create policy fund_installment_receipts_read_scoped on public.fund_installment_receipts
  for select to authenticated using (app_private.can_read_loan(loan_id));
create policy fund_installment_receipts_staff_insert on public.fund_installment_receipts
  for insert to authenticated with check (
    app_private.can_access_fund() and app_private.current_role() in ('manager', 'accountant')
  );
create policy fund_installment_receipts_staff_update on public.fund_installment_receipts
  for update to authenticated using (
    app_private.can_access_fund() and app_private.current_role() in ('manager', 'accountant')
  ) with check (
    app_private.can_access_fund() and app_private.current_role() in ('manager', 'accountant')
  );

create policy fund_expenses_staff_read on public.fund_expenses
  for select to authenticated using (app_private.is_staff_reader());
create policy fund_expenses_staff_insert on public.fund_expenses
  for insert to authenticated with check (
    app_private.can_access_fund() and app_private.current_role() in ('manager', 'accountant')
  );
create policy fund_expenses_staff_update on public.fund_expenses
  for update to authenticated using (
    app_private.can_access_fund() and app_private.current_role() in ('manager', 'accountant')
  ) with check (
    app_private.can_access_fund() and app_private.current_role() in ('manager', 'accountant')
  );

create policy fund_planned_items_staff_read on public.fund_planned_items
  for select to authenticated using (app_private.is_staff_reader());
create policy fund_planned_items_manager_insert on public.fund_planned_items
  for insert to authenticated with check (app_private.can_access_fund() and app_private.current_role() = 'manager');
create policy fund_planned_items_manager_update on public.fund_planned_items
  for update to authenticated using (app_private.can_access_fund() and app_private.current_role() = 'manager')
  with check (app_private.can_access_fund() and app_private.current_role() = 'manager');

create policy fund_settings_staff_read on public.fund_settings
  for select to authenticated using (app_private.is_staff_reader());
create policy fund_settings_manager_insert on public.fund_settings
  for insert to authenticated with check (app_private.can_access_fund() and app_private.current_role() = 'manager');
create policy fund_settings_manager_update on public.fund_settings
  for update to authenticated using (app_private.can_access_fund() and app_private.current_role() = 'manager')
  with check (app_private.can_access_fund() and app_private.current_role() = 'manager');

create policy fund_audit_log_staff_read on public.fund_audit_log
  for select to authenticated using (app_private.is_staff_reader());

-- Explicit grants: there are no client-side role/profile write paths or hard-delete paths.
revoke all on table public.fund_members, public.fund_user_profiles,
  public.fund_contribution_declarations, public.fund_contribution_receipts,
  public.fund_loans, public.fund_installment_receipts, public.fund_expenses,
  public.fund_planned_items, public.fund_settings, public.fund_audit_log
  from anon, authenticated;

grant select, insert, update on public.fund_members to authenticated;
grant select on public.fund_user_profiles to authenticated;
grant select, insert, update on public.fund_contribution_declarations to authenticated;
grant select, insert, update on public.fund_contribution_receipts to authenticated;
grant select, insert, update on public.fund_loans to authenticated;
grant select, insert, update on public.fund_installment_receipts to authenticated;
grant select, insert, update on public.fund_expenses to authenticated;
grant select, insert, update on public.fund_planned_items to authenticated;
grant select, insert, update on public.fund_settings to authenticated;
grant select on public.fund_audit_log to authenticated;

do $block$
declare
  v_table text;
begin
  foreach v_table in array array[
    'fund_members', 'fund_contribution_declarations', 'fund_contribution_receipts',
    'fund_loans', 'fund_installment_receipts', 'fund_expenses', 'fund_planned_items', 'fund_settings'
  ] loop
    execute format('create trigger %I_set_updated_at before update on public.%I for each row execute function app_private.set_updated_at()', v_table, v_table);
    execute format('create trigger %I_stamp_created_by before insert or update on public.%I for each row execute function app_private.stamp_created_by()', v_table, v_table);
    execute format('create trigger %I_audit after insert or update or delete on public.%I for each row execute function app_private.audit_fund_change()', v_table, v_table);
  end loop;
end;
$block$;

create trigger fund_user_profiles_set_updated_at before update on public.fund_user_profiles
  for each row execute function app_private.set_updated_at();

create trigger fund_installment_receipts_contract_limit
  before insert or update on public.fund_installment_receipts
  for each row execute function app_private.enforce_installment_receipt_limit();
create trigger fund_loans_not_below_receipts
  before update of principal, contractual_profit on public.fund_loans
  for each row execute function app_private.prevent_contract_below_receipts();

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'fund-receipt-attachments',
  'fund-receipt-attachments',
  false,
  15728640,
  array['application/pdf', 'image/jpeg', 'image/png', 'image/webp']
)
on conflict (id) do update set
  public = false,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

create policy "Fund receipt attachments: staff and member read"
on storage.objects for select to authenticated
using (
  bucket_id = 'fund-receipt-attachments'
  and app_private.can_access_fund()
  and (
    app_private.current_role() in ('manager', 'accountant')
    or (storage.foldername(name))[1] = app_private.current_member_code()
  )
);
create policy "Fund receipt attachments: staff upload"
on storage.objects for insert to authenticated
with check (
  bucket_id = 'fund-receipt-attachments'
  and app_private.can_access_fund()
  and app_private.current_role() in ('manager', 'accountant')
);
create policy "Fund receipt attachments: staff update"
on storage.objects for update to authenticated
using (
  bucket_id = 'fund-receipt-attachments'
  and app_private.can_access_fund()
  and app_private.current_role() in ('manager', 'accountant')
)
with check (
  bucket_id = 'fund-receipt-attachments'
  and app_private.can_access_fund()
  and app_private.current_role() in ('manager', 'accountant')
);
create policy "Fund receipt attachments: staff delete"
on storage.objects for delete to authenticated
using (
  bucket_id = 'fund-receipt-attachments'
  and app_private.can_access_fund()
  and app_private.current_role() in ('manager', 'accountant')
);

commit;
