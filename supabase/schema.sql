-- ============================================================================
-- MANAGER Platform — Complete Clean Reinstall SQL for Supabase PostgreSQL
-- Project: vlwgmbkadivchriafsca
--
-- هذا السكربت يعيد تثبيت جميع الجداول والأنواع والعلاقات وسياسات الأمان (RLS)
-- والدوال المطلوبة ليعمل التطبيق بالكامل بدون أي أخطاء (تسجيل Google/Email،
-- معالج إنشاء المنشأة، الفروع، المستودعات، المنتجات، المخزون، المبيعات، المشتريات،
-- العملاء، الموردين، الدفعات، المصروفات، الحسابات، ودخول الموظفين).
--
-- ملاحظة مهمة: الجزء الأول (Clean Reset) يحذف الجداول القديمة في public لإعادة
-- بنائها بشكل نظيف، ولا يحذف حسابات المستخدمين في auth.users.
-- ============================================================================

begin;

create extension if not exists pgcrypto;

-- ----------------------------------------------------------------------------
-- 1. Clean Reset of Public App Tables & Enums (Preserves auth.users)
-- ----------------------------------------------------------------------------
drop trigger if exists on_auth_user_created on auth.users;

drop table if exists public.journal_lines cascade;
drop table if exists public.journal_entries cascade;
drop table if exists public.accounts cascade;
drop table if exists public.expenses cascade;
drop table if exists public.payments cascade;
drop table if exists public.sale_items cascade;
drop table if exists public.sales cascade;
drop table if exists public.purchase_items cascade;
drop table if exists public.purchases cascade;
drop table if exists public.stock_movements cascade;
drop table if exists public.stock_levels cascade;
drop table if exists public.products cascade;
drop table if exists public.categories cascade;
drop table if exists public.customers cascade;
drop table if exists public.suppliers cascade;
drop table if exists public.warehouses cascade;
drop table if exists public.branches cascade;
drop table if exists public.members cascade;
drop table if exists public.employee_sessions cascade;
drop table if exists public.employee_access_requests cascade;

-- Legacy tables from earlier versions (dropped safely if present)
drop table if exists public.audit_logs cascade;
drop table if exists public.notifications cascade;
drop table if exists public.cash_sessions cascade;
drop table if exists public.currencies cascade;
drop table if exists public.payment_methods cascade;
drop table if exists public.returns cascade;
drop table if exists public.stock_transfers cascade;
drop table if exists public.stock_counts cascade;
drop table if exists public.barcodes cascade;
drop table if exists public.product_variants cascade;
drop table if exists public.devices cascade;
drop table if exists public.employee_trusted_devices cascade;
drop table if exists public.employees cascade;
drop table if exists public.roles cascade;
drop table if exists public.stores cascade;
drop table if exists public.organization_members cascade;
drop table if exists public.org_links cascade;
drop table if exists public.user_profiles cascade;

drop table if exists public.organizations cascade;
drop table if exists public.profiles cascade;

drop type if exists public.stock_reason cascade;
drop type if exists public.payment_method cascade;
drop type if exists public.sale_status cascade;
drop type if exists public.account_type cascade;
drop type if exists public.member_role cascade;

-- ----------------------------------------------------------------------------
-- 2. PostgreSQL Enums
-- ----------------------------------------------------------------------------
create type public.member_role as enum ('owner', 'manager', 'cashier', 'accountant');
create type public.account_type as enum ('asset', 'liability', 'equity', 'revenue', 'expense');
create type public.sale_status as enum ('completed', 'refunded', 'void');
create type public.payment_method as enum ('cash', 'card', 'transfer', 'credit');
create type public.stock_reason as enum (
  'opening',
  'purchase',
  'purchase_return',
  'sale',
  'sale_return',
  'adjustment',
  'transfer_in',
  'transfer_out'
);

-- ----------------------------------------------------------------------------
-- 3. Core Identity, Organizations & Members
-- ----------------------------------------------------------------------------
create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  full_name text not null default '',
  phone text,
  locale text not null default 'ar',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.organizations (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  business_type text not null default 'general',
  base_currency text not null default 'ILS',
  settings jsonb not null default '{}'::jsonb,
  created_by uuid not null default auth.uid() references auth.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);
create index idx_organizations_created_by on public.organizations(created_by) where deleted_at is null;

create table public.branches (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.organizations(id) on delete cascade,
  name text not null,
  code text,
  address text,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);
create index idx_branches_org_id on public.branches(org_id) where deleted_at is null;

create table public.members (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.organizations(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  branch_id uuid references public.branches(id) on delete set null,
  role public.member_role not null default 'cashier',
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  unique (org_id, user_id)
);
create index idx_members_user_id on public.members(user_id) where deleted_at is null;
create index idx_members_org_id on public.members(org_id) where deleted_at is null;

create table public.warehouses (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.organizations(id) on delete cascade,
  branch_id uuid references public.branches(id) on delete set null,
  name text not null,
  is_default boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);
create index idx_warehouses_org_id on public.warehouses(org_id) where deleted_at is null;

-- ----------------------------------------------------------------------------
-- 4. Catalog, Inventory & Stock Movements
-- ----------------------------------------------------------------------------
create table public.categories (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.organizations(id) on delete cascade,
  name text not null,
  parent_id uuid references public.categories(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);
create index idx_categories_org_id on public.categories(org_id) where deleted_at is null;

create table public.products (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.organizations(id) on delete cascade,
  category_id uuid references public.categories(id) on delete set null,
  name text not null,
  sku text,
  barcode text,
  unit text not null default 'قطعة',
  cost_price numeric not null default 0,
  sale_price numeric not null default 0,
  track_stock boolean not null default true,
  reorder_level numeric not null default 0,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);
create index idx_products_org_id on public.products(org_id) where deleted_at is null;
create index idx_products_barcode on public.products(org_id, barcode) where barcode is not null and deleted_at is null;

create table public.stock_levels (
  org_id uuid not null references public.organizations(id) on delete cascade,
  warehouse_id uuid not null references public.warehouses(id) on delete cascade,
  product_id uuid not null references public.products(id) on delete cascade,
  qty numeric not null default 0,
  updated_at timestamptz not null default now(),
  primary key (org_id, warehouse_id, product_id)
);
create index idx_stock_levels_org_id on public.stock_levels(org_id);

create table public.stock_movements (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.organizations(id) on delete cascade,
  warehouse_id uuid not null references public.warehouses(id) on delete cascade,
  product_id uuid not null references public.products(id) on delete cascade,
  qty_delta numeric not null,
  reason public.stock_reason not null default 'adjustment',
  ref_type text,
  ref_id uuid,
  note text,
  created_by uuid,
  created_at timestamptz not null default now()
);
create index idx_stock_movements_org_id on public.stock_movements(org_id, created_at desc);

-- ----------------------------------------------------------------------------
-- 5. Suppliers, Customers, Purchases & Sales
-- ----------------------------------------------------------------------------
create table public.suppliers (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.organizations(id) on delete cascade,
  name text not null,
  phone text,
  email text,
  address text,
  note text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);
create index idx_suppliers_org_id on public.suppliers(org_id) where deleted_at is null;

create table public.customers (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.organizations(id) on delete cascade,
  name text not null,
  phone text,
  email text,
  address text,
  note text,
  credit_limit numeric not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);
create index idx_customers_org_id on public.customers(org_id) where deleted_at is null;

create table public.purchases (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.organizations(id) on delete cascade,
  warehouse_id uuid references public.warehouses(id) on delete set null,
  supplier_id uuid references public.suppliers(id) on delete set null,
  number text,
  total numeric not null default 0,
  currency text not null default 'ILS',
  exchange_rate numeric not null default 1,
  note text,
  purchased_at timestamptz not null default now(),
  created_by uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);
create index idx_purchases_org_id on public.purchases(org_id, purchased_at desc) where deleted_at is null;

create table public.purchase_items (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.organizations(id) on delete cascade,
  purchase_id uuid not null references public.purchases(id) on delete cascade,
  product_id uuid not null references public.products(id) on delete restrict,
  qty numeric not null,
  unit_cost numeric not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);
create index idx_purchase_items_purchase on public.purchase_items(purchase_id) where deleted_at is null;

create table public.sales (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.organizations(id) on delete cascade,
  branch_id uuid references public.branches(id) on delete set null,
  warehouse_id uuid references public.warehouses(id) on delete set null,
  customer_id uuid references public.customers(id) on delete set null,
  cashier_id uuid,
  status public.sale_status not null default 'completed',
  subtotal numeric not null default 0,
  discount numeric not null default 0,
  tax numeric not null default 0,
  total numeric not null default 0,
  paid numeric not null default 0,
  currency text not null default 'ILS',
  exchange_rate numeric not null default 1,
  note text,
  sold_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);
create index idx_sales_org_id on public.sales(org_id, sold_at desc) where deleted_at is null;

create table public.sale_items (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.organizations(id) on delete cascade,
  sale_id uuid not null references public.sales(id) on delete cascade,
  product_id uuid not null references public.products(id) on delete restrict,
  qty numeric not null,
  unit_price numeric not null default 0,
  discount numeric not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);
create index idx_sale_items_sale on public.sale_items(sale_id) where deleted_at is null;

-- ----------------------------------------------------------------------------
-- 6. Payments, Expenses & Accounting
-- ----------------------------------------------------------------------------
create table public.payments (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.organizations(id) on delete cascade,
  sale_id uuid references public.sales(id) on delete set null,
  customer_id uuid references public.customers(id) on delete set null,
  amount numeric not null,
  currency text not null default 'ILS',
  exchange_rate numeric not null default 1,
  method public.payment_method not null default 'cash',
  note text,
  paid_at timestamptz not null default now(),
  created_by uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);
create index idx_payments_org_id on public.payments(org_id, paid_at desc) where deleted_at is null;

create table public.expenses (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.organizations(id) on delete cascade,
  branch_id uuid references public.branches(id) on delete set null,
  category text not null default 'other',
  amount numeric not null,
  currency text not null default 'ILS',
  exchange_rate numeric not null default 1,
  note text,
  paid_at timestamptz not null default now(),
  created_by uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);
create index idx_expenses_org_id on public.expenses(org_id, paid_at desc) where deleted_at is null;

create table public.accounts (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.organizations(id) on delete cascade,
  code text,
  name text not null,
  type public.account_type not null default 'asset',
  parent_id uuid references public.accounts(id) on delete set null,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);
create unique index idx_accounts_org_code on public.accounts(org_id, code) where code is not null and deleted_at is null;

create table public.journal_entries (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.organizations(id) on delete cascade,
  entry_date date not null default current_date,
  memo text,
  ref_type text,
  ref_id uuid,
  created_by uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);
create index idx_journal_entries_org_id on public.journal_entries(org_id, entry_date desc) where deleted_at is null;

create table public.journal_lines (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.organizations(id) on delete cascade,
  entry_id uuid not null references public.journal_entries(id) on delete cascade,
  account_id uuid not null references public.accounts(id) on delete restrict,
  debit numeric not null default 0,
  credit numeric not null default 0,
  currency text not null default 'ILS',
  created_at timestamptz not null default now()
);
create index idx_journal_lines_entry_id on public.journal_lines(entry_id);

-- ----------------------------------------------------------------------------
-- 7. Employee Approval Codes & Scoped Sessions
-- ----------------------------------------------------------------------------
create table public.employee_access_requests (
  id text primary key,
  org_id uuid not null references public.organizations(id) on delete cascade,
  employee_id text not null,
  employee_name text not null,
  employee_email text not null,
  employment_code text not null,
  access_code_6 text not null,
  status text not null default 'pending',
  expires_at timestamptz not null,
  created_at timestamptz not null default now()
);
create index idx_emp_access_req_org on public.employee_access_requests(org_id, created_at desc);

create table public.employee_sessions (
  session_token text primary key,
  org_id uuid not null references public.organizations(id) on delete cascade,
  employee_id text not null,
  expires_at timestamptz not null,
  created_at timestamptz not null default now()
);
create index idx_emp_sessions_org on public.employee_sessions(org_id);

-- ----------------------------------------------------------------------------
-- 8. Profile Auto-Creation Trigger & Backfill for Existing Users
-- ----------------------------------------------------------------------------
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.profiles (id, full_name, locale)
  values (
    new.id,
    coalesce(
      nullif(trim(new.raw_user_meta_data->>'display_name'), ''),
      nullif(trim(new.raw_user_meta_data->>'full_name'), ''),
      nullif(trim(new.raw_user_meta_data->>'name'), ''),
      split_part(coalesce(new.email, 'المدير'), '@', 1)
    ),
    'ar'
  )
  on conflict (id) do nothing;
  return new;
end;
$$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

insert into public.profiles (id, full_name, locale)
select
  u.id,
  coalesce(
    nullif(trim(u.raw_user_meta_data->>'display_name'), ''),
    nullif(trim(u.raw_user_meta_data->>'full_name'), ''),
    nullif(trim(u.raw_user_meta_data->>'name'), ''),
    split_part(coalesce(u.email, 'المدير'), '@', 1)
  ),
  'ar'
from auth.users u
on conflict (id) do nothing;

-- ----------------------------------------------------------------------------
-- 9. RLS Security Helper Functions
-- ----------------------------------------------------------------------------
create or replace function public.is_org_member(p_org_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.organizations o
    where o.id = p_org_id
      and o.created_by = auth.uid()
      and o.deleted_at is null
  )
  or exists (
    select 1 from public.members m
    where m.org_id = p_org_id
      and m.user_id = auth.uid()
      and m.is_active = true
      and m.deleted_at is null
  );
$$;

create or replace function public.is_org_owner(p_org_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.organizations o
    where o.id = p_org_id
      and o.created_by = auth.uid()
      and o.deleted_at is null
  )
  or exists (
    select 1 from public.members m
    where m.org_id = p_org_id
      and m.user_id = auth.uid()
      and m.role = 'owner'
      and m.is_active = true
      and m.deleted_at is null
  );
$$;

-- ----------------------------------------------------------------------------
-- 10. Row Level Security (RLS) Policies
-- ----------------------------------------------------------------------------
alter table public.profiles enable row level security;
drop policy if exists "profiles_self" on public.profiles;
create policy "profiles_self" on public.profiles
  for all to authenticated
  using (id = auth.uid())
  with check (id = auth.uid());

alter table public.organizations enable row level security;
drop policy if exists "orgs_select_member" on public.organizations;
create policy "orgs_select_member" on public.organizations
  for select to authenticated
  using (created_by = auth.uid() or public.is_org_member(id));

drop policy if exists "orgs_insert_owner" on public.organizations;
create policy "orgs_insert_owner" on public.organizations
  for insert to authenticated
  with check (created_by = auth.uid());

drop policy if exists "orgs_update_member" on public.organizations;
create policy "orgs_update_member" on public.organizations
  for update to authenticated
  using (public.is_org_member(id))
  with check (public.is_org_member(id));

drop policy if exists "orgs_delete_owner" on public.organizations;
create policy "orgs_delete_owner" on public.organizations
  for delete to authenticated
  using (created_by = auth.uid());

alter table public.members enable row level security;
drop policy if exists "members_select" on public.members;
create policy "members_select" on public.members
  for select to authenticated
  using (user_id = auth.uid() or public.is_org_member(org_id));

drop policy if exists "members_insert" on public.members;
create policy "members_insert" on public.members
  for insert to authenticated
  with check (
    public.is_org_owner(org_id)
    or (
      user_id = auth.uid()
      and exists (
        select 1 from public.organizations o
        where o.id = org_id and o.created_by = auth.uid()
      )
    )
  );

drop policy if exists "members_update" on public.members;
create policy "members_update" on public.members
  for update to authenticated
  using (public.is_org_owner(org_id))
  with check (public.is_org_owner(org_id));

drop policy if exists "members_delete" on public.members;
create policy "members_delete" on public.members
  for delete to authenticated
  using (public.is_org_owner(org_id));

do $$
declare
  t text;
  org_tables text[] := array[
    'branches',
    'warehouses',
    'categories',
    'products',
    'stock_levels',
    'stock_movements',
    'suppliers',
    'customers',
    'purchases',
    'purchase_items',
    'sales',
    'sale_items',
    'payments',
    'expenses',
    'accounts',
    'journal_entries',
    'journal_lines',
    'employee_access_requests',
    'employee_sessions'
  ];
begin
  foreach t in array org_tables loop
    execute format('alter table public.%I enable row level security;', t);
    execute format('drop policy if exists "org_member_all" on public.%I;', t);
    execute format(
      'create policy "org_member_all" on public.%I for all to authenticated
       using (public.is_org_member(org_id))
       with check (public.is_org_member(org_id));',
      t
    );
  end loop;
end $$;

-- ----------------------------------------------------------------------------
-- 11. Employee 6-Digit Code Login RPCs (Reads from organizations.settings)
-- ----------------------------------------------------------------------------
create or replace function public.request_employee_access_code(
  p_email text,
  p_employment_code text
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_org record;
  v_emp jsonb;
  v_code text;
  v_req_id text;
  v_expires timestamptz := now() + interval '15 minutes';
  v_notifs jsonb;
  v_notif_id text;
  v_new_notif jsonb;
begin
  select o.id, o.name, o.settings, elem
  into v_org
  from public.organizations o,
       jsonb_array_elements(coalesce(o.settings->'collections'->'employees', '[]'::jsonb)) elem
  where o.deleted_at is null
    and lower(trim(coalesce(elem->>'email', ''))) = lower(trim(p_email))
    and upper(trim(coalesce(elem->>'employmentCode', ''))) = upper(trim(p_employment_code))
  limit 1;

  if not found then
    return jsonb_build_object('ok', false, 'error', 'البريد الإلكتروني أو كود التوظيف غير صحيح.');
  end if;

  v_emp := v_org.elem;
  if not coalesce((v_emp->>'isActive')::boolean, true) then
    return jsonb_build_object('ok', false, 'error', 'تم تعطيل حساب هذا الموظف من قبل صاحب المتجر.');
  end if;

  update public.employee_access_requests
  set status = 'expired'
  where employee_id = (v_emp->>'id') and status = 'pending';

  v_code := lpad((floor(random() * 900000) + 100000)::text, 6, '0');
  v_req_id := 'ereq_' || extract(epoch from now())::bigint::text || '_' || substr(md5(random()::text), 1, 6);
  v_notif_id := 'notif_emp_' || extract(epoch from now())::bigint::text || '_' || substr(md5(random()::text), 1, 6);

  insert into public.employee_access_requests (
    id, org_id, employee_id, employee_name, employee_email, employment_code, access_code_6, status, expires_at
  ) values (
    v_req_id,
    v_org.id,
    v_emp->>'id',
    coalesce(v_emp->>'name', ''),
    coalesce(v_emp->>'email', ''),
    coalesce(v_emp->>'employmentCode', ''),
    v_code,
    'pending',
    v_expires
  );

  v_new_notif := jsonb_build_object(
    'id', v_notif_id,
    'orgId', v_org.id::text,
    'createdBy', coalesce(v_emp->>'id', 'system'),
    'category', 'employee',
    'title', 'طلب دخول موظف: ' || coalesce(v_emp->>'name', ''),
    'message', 'كود الموافقة للموظف (' || coalesce(v_emp->>'employmentCode', '') || '): ' || v_code || ' — صالح لمدة 15 دقيقة.',
    'severity', 'info',
    'isRead', false,
    'targetSection', 'employees',
    'createdAtIso', to_char(now() at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"')
  );

  v_notifs := coalesce(v_org.settings->'collections'->'notifications', '[]'::jsonb) || jsonb_build_array(v_new_notif);
  update public.organizations
  set settings = jsonb_set(
        jsonb_set(coalesce(settings, '{}'::jsonb), '{collections}', coalesce(settings->'collections', '{}'::jsonb), true),
        '{collections,notifications}',
        v_notifs,
        true
      ),
      updated_at = now()
  where id = v_org.id;

  return jsonb_build_object(
    'ok', true,
    'requestId', v_req_id,
    'orgId', v_org.id::text,
    'orgName', v_org.name,
    'employeeName', coalesce(v_emp->>'name', ''),
    'expiresAt', to_char(v_expires at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"')
  );
end;
$$;

create or replace function public.login_employee_with_saved_code(
  p_email text,
  p_employment_code text,
  p_device_id text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_org record;
  v_emp jsonb;
  v_token text;
  v_expires timestamptz := now() + interval '12 hours';
begin
  select o.id, o.name, elem
  into v_org
  from public.organizations o,
       jsonb_array_elements(coalesce(o.settings->'collections'->'employees', '[]'::jsonb)) elem
  where o.deleted_at is null
    and lower(trim(coalesce(elem->>'email', ''))) = lower(trim(p_email))
    and upper(trim(coalesce(elem->>'employmentCode', ''))) = upper(trim(p_employment_code))
  limit 1;

  if not found then
    return jsonb_build_object('ok', false, 'needsFirstTimeOtp', false, 'error', 'البريد الإلكتروني أو كود التوظيف غير صحيح.');
  end if;

  v_emp := v_org.elem;
  if not coalesce((v_emp->>'isActive')::boolean, true) then
    return jsonb_build_object('ok', false, 'needsFirstTimeOtp', false, 'error', 'تم تعطيل حساب هذا الموظف من قبل صاحب المتجر.');
  end if;

  if not coalesce((v_emp->>'firstLoginVerified')::boolean, false) then
    return jsonb_build_object('ok', false, 'needsFirstTimeOtp', true, 'orgId', v_org.id::text);
  end if;

  v_token := encode(gen_random_bytes(32), 'hex');
  insert into public.employee_sessions (session_token, org_id, employee_id, expires_at)
  values (v_token, v_org.id, v_emp->>'id', v_expires);

  return jsonb_build_object(
    'ok', true,
    'requiresOwnerOtp', false,
    'sessionToken', v_token,
    'orgId', v_org.id::text,
    'orgName', coalesce(v_org.name, ''),
    'employee', v_emp || '{"firstLoginVerified": true}'::jsonb,
    'expiresAt', to_char(v_expires at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"')
  );
end;
$$;

create or replace function public.verify_employee_access_code(
  p_email text,
  p_employment_code text,
  p_code text,
  p_device_id text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_org record;
  v_emp jsonb;
  v_req record;
  v_token text;
  v_expires timestamptz := now() + interval '12 hours';
  v_updated_emps jsonb;
  v_updated_emp jsonb;
begin
  select o.id, o.name, o.settings, elem
  into v_org
  from public.organizations o,
       jsonb_array_elements(coalesce(o.settings->'collections'->'employees', '[]'::jsonb)) elem
  where o.deleted_at is null
    and lower(trim(coalesce(elem->>'email', ''))) = lower(trim(p_email))
    and upper(trim(coalesce(elem->>'employmentCode', ''))) = upper(trim(p_employment_code))
  limit 1;

  if not found then
    return jsonb_build_object('ok', false, 'error', 'بيانات الموظف غير صالحة.');
  end if;

  v_emp := v_org.elem;
  if not coalesce((v_emp->>'isActive')::boolean, true) then
    return jsonb_build_object('ok', false, 'error', 'حساب الموظف معطل.');
  end if;

  select * into v_req
  from public.employee_access_requests
  where org_id = v_org.id
    and employee_id = (v_emp->>'id')
    and status in ('pending', 'approved')
    and expires_at > now()
  order by created_at desc
  limit 1;

  if not found then
    return jsonb_build_object('ok', false, 'error', 'لا يوجد طلب دخول نشط أو انتهت صلاحية الكود.');
  end if;

  if trim(p_code) <> v_req.access_code_6 then
    return jsonb_build_object('ok', false, 'error', 'كود الموافقة المكون من 6 أرقام غير صحيح.');
  end if;

  update public.employee_access_requests set status = 'used' where id = v_req.id;

  v_updated_emp := v_emp || '{"firstLoginVerified": true}'::jsonb;
  select jsonb_agg(
    case when e->>'id' = v_emp->>'id' then v_updated_emp else e end
  ) into v_updated_emps
  from jsonb_array_elements(coalesce(v_org.settings->'collections'->'employees', '[]'::jsonb)) e;

  update public.organizations
  set settings = jsonb_set(settings, '{collections,employees}', coalesce(v_updated_emps, '[]'::jsonb), true),
      updated_at = now()
  where id = v_org.id;

  v_token := encode(gen_random_bytes(32), 'hex');
  insert into public.employee_sessions (session_token, org_id, employee_id, expires_at)
  values (v_token, v_org.id, v_emp->>'id', v_expires);

  return jsonb_build_object(
    'ok', true,
    'sessionToken', v_token,
    'orgId', v_org.id::text,
    'orgName', coalesce(v_org.name, ''),
    'employee', v_updated_emp,
    'expiresAt', to_char(v_expires at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"')
  );
end;
$$;

create or replace function public.get_employee_workspace_bundle(
  p_session_token text
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_sess record;
  v_org record;
  v_emp jsonb;
begin
  select * into v_sess
  from public.employee_sessions
  where session_token = p_session_token
    and expires_at > now()
  limit 1;

  if not found then
    raise exception 'انتهت جلسة الموظف. يرجى إعادة تسجيل الدخول.';
  end if;

  select * into v_org from public.organizations where id = v_sess.org_id and deleted_at is null;
  if not found then
    raise exception 'المنشأة غير موجودة.';
  end if;

  select elem into v_emp
  from jsonb_array_elements(coalesce(v_org.settings->'collections'->'employees', '[]'::jsonb)) elem
  where elem->>'id' = v_sess.employee_id
    and coalesce((elem->>'isActive')::boolean, true) = true
  limit 1;

  if v_emp is null then
    raise exception 'تم تعطيل حساب الموظف.';
  end if;

  return jsonb_build_object(
    'organization', row_to_json(v_org),
    'employee', v_emp,
    'branches', coalesce((select jsonb_agg(row_to_json(b) order by b.created_at asc) from public.branches b where b.org_id = v_org.id and b.deleted_at is null), '[]'::jsonb),
    'warehouses', coalesce((select jsonb_agg(row_to_json(w) order by w.created_at asc) from public.warehouses w where w.org_id = v_org.id and w.deleted_at is null), '[]'::jsonb),
    'categories', coalesce((select jsonb_agg(row_to_json(c)) from public.categories c where c.org_id = v_org.id and c.deleted_at is null), '[]'::jsonb),
    'products', coalesce((select jsonb_agg(row_to_json(p)) from public.products p where p.org_id = v_org.id and p.deleted_at is null), '[]'::jsonb),
    'stock_levels', coalesce((select jsonb_agg(row_to_json(sl)) from public.stock_levels sl where sl.org_id = v_org.id), '[]'::jsonb),
    'stock_movements', coalesce((select jsonb_agg(row_to_json(sm) order by sm.created_at desc) from public.stock_movements sm where sm.org_id = v_org.id), '[]'::jsonb),
    'suppliers', coalesce((select jsonb_agg(row_to_json(s)) from public.suppliers s where s.org_id = v_org.id and s.deleted_at is null), '[]'::jsonb),
    'customers', coalesce((select jsonb_agg(row_to_json(cu)) from public.customers cu where cu.org_id = v_org.id and cu.deleted_at is null), '[]'::jsonb),
    'purchases', coalesce((select jsonb_agg(row_to_json(pu) order by pu.purchased_at desc) from public.purchases pu where pu.org_id = v_org.id and pu.deleted_at is null), '[]'::jsonb),
    'purchase_items', coalesce((select jsonb_agg(row_to_json(pi)) from public.purchase_items pi where pi.org_id = v_org.id and pi.deleted_at is null), '[]'::jsonb),
    'sales', coalesce((select jsonb_agg(row_to_json(sa) order by sa.sold_at desc) from public.sales sa where sa.org_id = v_org.id and sa.deleted_at is null), '[]'::jsonb),
    'sale_items', coalesce((select jsonb_agg(row_to_json(si)) from public.sale_items si where si.org_id = v_org.id and si.deleted_at is null), '[]'::jsonb),
    'payments', coalesce((select jsonb_agg(row_to_json(pa) order by pa.paid_at desc) from public.payments pa where pa.org_id = v_org.id and pa.deleted_at is null), '[]'::jsonb),
    'expenses', coalesce((select jsonb_agg(row_to_json(ex) order by ex.paid_at desc) from public.expenses ex where ex.org_id = v_org.id and ex.deleted_at is null), '[]'::jsonb),
    'accounts', coalesce((select jsonb_agg(row_to_json(ac)) from public.accounts ac where ac.org_id = v_org.id and ac.deleted_at is null), '[]'::jsonb)
  );
end;
$$;

-- ----------------------------------------------------------------------------
-- 12. Permissions, Realtime & PostgREST Schema Cache Reload
-- ----------------------------------------------------------------------------
grant usage on schema public to anon, authenticated;
grant select, insert, update, delete on all tables in schema public to authenticated;
grant execute on function public.is_org_member(uuid), public.is_org_owner(uuid) to authenticated;
grant execute on function public.request_employee_access_code(text, text) to anon, authenticated;
grant execute on function public.login_employee_with_saved_code(text, text, text) to anon, authenticated;
grant execute on function public.verify_employee_access_code(text, text, text, text) to anon, authenticated;
grant execute on function public.get_employee_workspace_bundle(text) to anon, authenticated;

do $$
begin
  alter publication supabase_realtime add table public.organizations;
exception when duplicate_object then null;
end $$;

commit;

-- Force PostgREST to reload schema cache immediately
notify pgrst, 'reload schema';
