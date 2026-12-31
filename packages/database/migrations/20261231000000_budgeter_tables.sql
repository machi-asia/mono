-- ==============================================================================
-- Migration: 20261231000000_budgeter_tables.sql
-- Description: Creates tables for Machi Budgeter (budgeter.machi.asia) with
--              RLS, FK indexes, updated_at triggers, and role grants.
--              All user-owned tables allow Supabase authenticated users
--              (including Anonymous Auth guest sessions).
-- ==============================================================================

-- ── 1. Helper trigger for updated_at ──────────────────────────────────────────

create or replace function public.budgeter_set_updated_at()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
begin
  new.updated_at = timezone('utc'::text, now());
  return new;
end;
$$;

-- ── 2. Wallets ────────────────────────────────────────────────────────────────

create table if not exists public.budgeter_wallets (
  user_id uuid primary key references auth.users(id) on delete cascade,
  current_balance numeric(12, 2) not null default 0,
  currency text not null default 'PHP'
    check (currency in ('PHP', 'USD', 'EUR', 'JPY', 'SGD')),
  created_at timestamptz not null default timezone('utc'::text, now()),
  updated_at timestamptz not null default timezone('utc'::text, now())
);

drop trigger if exists trg_budgeter_wallets_updated_at on public.budgeter_wallets;
create trigger trg_budgeter_wallets_updated_at
  before update on public.budgeter_wallets
  for each row
  execute function public.budgeter_set_updated_at();

alter table public.budgeter_wallets enable row level security;

-- ── 3. Custom Labels & Lucide Icon Tags ───────────────────────────────────────

create table if not exists public.budgeter_labels (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  name text not null check (length(trim(name)) > 0 and length(name) <= 60),
  icon text not null default 'Tag',
  color text not null default 'violet'
    check (color in ('emerald', 'blue', 'violet', 'orange', 'yellow', 'rose', 'neutral')),
  kind text not null default 'both'
    check (kind in ('expense', 'income', 'both')),
  created_at timestamptz not null default timezone('utc'::text, now()),
  unique (user_id, name)
);

create index if not exists idx_budgeter_labels_user on public.budgeter_labels (user_id);

alter table public.budgeter_labels enable row level security;

-- ── 4. Recurring Subscriptions & Income ───────────────────────────────────────

create table if not exists public.budgeter_recurring_items (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  title text not null check (length(trim(title)) > 0 and length(title) <= 120),
  amount numeric(12, 2) not null check (amount > 0),
  type text not null check (type in ('expense', 'income')),
  cadence text not null default 'monthly'
    check (cadence in ('monthly', 'weekly', 'biweekly', 'semimonthly', 'yearly')),
  day_of_month integer check (day_of_month is null or (day_of_month >= 1 and day_of_month <= 31)),
  second_day_of_month integer check (second_day_of_month is null or (second_day_of_month >= 1 and second_day_of_month <= 31)),
  day_of_week integer check (day_of_week is null or (day_of_week >= 0 and day_of_week <= 6)),
  month_of_year integer check (month_of_year is null or (month_of_year >= 1 and month_of_year <= 12)),
  start_date date not null default current_date,
  end_date date check (end_date is null or end_date >= start_date),
  active boolean not null default true,
  label_id uuid references public.budgeter_labels(id) on delete set null,
  icon_override text,
  note text not null default '',
  created_at timestamptz not null default timezone('utc'::text, now()),
  updated_at timestamptz not null default timezone('utc'::text, now())
);

create index if not exists idx_budgeter_recurring_user on public.budgeter_recurring_items (user_id);
create index if not exists idx_budgeter_recurring_label on public.budgeter_recurring_items (label_id);

drop trigger if exists trg_budgeter_recurring_updated_at on public.budgeter_recurring_items;
create trigger trg_budgeter_recurring_updated_at
  before update on public.budgeter_recurring_items
  for each row
  execute function public.budgeter_set_updated_at();

alter table public.budgeter_recurring_items enable row level security;

-- ── 5. One-Time Transactions ──────────────────────────────────────────────────

create table if not exists public.budgeter_transactions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  title text not null check (length(trim(title)) > 0 and length(title) <= 120),
  amount numeric(12, 2) not null check (amount > 0),
  type text not null check (type in ('expense', 'income')),
  date date not null default current_date,
  label_id uuid references public.budgeter_labels(id) on delete set null,
  icon_override text,
  note text not null default '',
  applied_to_wallet boolean not null default true,
  created_at timestamptz not null default timezone('utc'::text, now()),
  updated_at timestamptz not null default timezone('utc'::text, now())
);

create index if not exists idx_budgeter_tx_user_date on public.budgeter_transactions (user_id, date desc);
create index if not exists idx_budgeter_tx_label on public.budgeter_transactions (label_id);

drop trigger if exists trg_budgeter_transactions_updated_at on public.budgeter_transactions;
create trigger trg_budgeter_transactions_updated_at
  before update on public.budgeter_transactions
  for each row
  execute function public.budgeter_set_updated_at();

alter table public.budgeter_transactions enable row level security;

-- ── 6. Per-Date Recurring Occurrence Skips ────────────────────────────────────

create table if not exists public.budgeter_recurring_skips (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  recurring_item_id uuid not null references public.budgeter_recurring_items(id) on delete cascade,
  skip_date date not null,
  created_at timestamptz not null default timezone('utc'::text, now()),
  unique (recurring_item_id, skip_date)
);

create index if not exists idx_budgeter_skips_user on public.budgeter_recurring_skips (user_id);
create index if not exists idx_budgeter_skips_item_date on public.budgeter_recurring_skips (recurring_item_id, skip_date);

alter table public.budgeter_recurring_skips enable row level security;

-- ── 7. Row Level Security Policies ────────────────────────────────────────────

do $do$
begin
  -- Wallets
  if not exists (select 1 from pg_policies where schemaname='public' and tablename='budgeter_wallets' and policyname='Users can view own budgeter wallet') then
    create policy "Users can view own budgeter wallet" on public.budgeter_wallets
      for select to authenticated using ((select auth.uid()) = user_id);
  end if;
  if not exists (select 1 from pg_policies where schemaname='public' and tablename='budgeter_wallets' and policyname='Users can insert own budgeter wallet') then
    create policy "Users can insert own budgeter wallet" on public.budgeter_wallets
      for insert to authenticated with check ((select auth.uid()) = user_id);
  end if;
  if not exists (select 1 from pg_policies where schemaname='public' and tablename='budgeter_wallets' and policyname='Users can update own budgeter wallet') then
    create policy "Users can update own budgeter wallet" on public.budgeter_wallets
      for update to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
  end if;
  if not exists (select 1 from pg_policies where schemaname='public' and tablename='budgeter_wallets' and policyname='Users can delete own budgeter wallet') then
    create policy "Users can delete own budgeter wallet" on public.budgeter_wallets
      for delete to authenticated using ((select auth.uid()) = user_id);
  end if;

  -- Labels
  if not exists (select 1 from pg_policies where schemaname='public' and tablename='budgeter_labels' and policyname='Users can view own budgeter labels') then
    create policy "Users can view own budgeter labels" on public.budgeter_labels
      for select to authenticated using ((select auth.uid()) = user_id);
  end if;
  if not exists (select 1 from pg_policies where schemaname='public' and tablename='budgeter_labels' and policyname='Users can insert own budgeter labels') then
    create policy "Users can insert own budgeter labels" on public.budgeter_labels
      for insert to authenticated with check ((select auth.uid()) = user_id);
  end if;
  if not exists (select 1 from pg_policies where schemaname='public' and tablename='budgeter_labels' and policyname='Users can update own budgeter labels') then
    create policy "Users can update own budgeter labels" on public.budgeter_labels
      for update to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
  end if;
  if not exists (select 1 from pg_policies where schemaname='public' and tablename='budgeter_labels' and policyname='Users can delete own budgeter labels') then
    create policy "Users can delete own budgeter labels" on public.budgeter_labels
      for delete to authenticated using ((select auth.uid()) = user_id);
  end if;

  -- Recurring items
  if not exists (select 1 from pg_policies where schemaname='public' and tablename='budgeter_recurring_items' and policyname='Users can view own budgeter recurring items') then
    create policy "Users can view own budgeter recurring items" on public.budgeter_recurring_items
      for select to authenticated using ((select auth.uid()) = user_id);
  end if;
  if not exists (select 1 from pg_policies where schemaname='public' and tablename='budgeter_recurring_items' and policyname='Users can insert own budgeter recurring items') then
    create policy "Users can insert own budgeter recurring items" on public.budgeter_recurring_items
      for insert to authenticated with check ((select auth.uid()) = user_id);
  end if;
  if not exists (select 1 from pg_policies where schemaname='public' and tablename='budgeter_recurring_items' and policyname='Users can update own budgeter recurring items') then
    create policy "Users can update own budgeter recurring items" on public.budgeter_recurring_items
      for update to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
  end if;
  if not exists (select 1 from pg_policies where schemaname='public' and tablename='budgeter_recurring_items' and policyname='Users can delete own budgeter recurring items') then
    create policy "Users can delete own budgeter recurring items" on public.budgeter_recurring_items
      for delete to authenticated using ((select auth.uid()) = user_id);
  end if;

  -- Transactions
  if not exists (select 1 from pg_policies where schemaname='public' and tablename='budgeter_transactions' and policyname='Users can view own budgeter transactions') then
    create policy "Users can view own budgeter transactions" on public.budgeter_transactions
      for select to authenticated using ((select auth.uid()) = user_id);
  end if;
  if not exists (select 1 from pg_policies where schemaname='public' and tablename='budgeter_transactions' and policyname='Users can insert own budgeter transactions') then
    create policy "Users can insert own budgeter transactions" on public.budgeter_transactions
      for insert to authenticated with check ((select auth.uid()) = user_id);
  end if;
  if not exists (select 1 from pg_policies where schemaname='public' and tablename='budgeter_transactions' and policyname='Users can update own budgeter transactions') then
    create policy "Users can update own budgeter transactions" on public.budgeter_transactions
      for update to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
  end if;
  if not exists (select 1 from pg_policies where schemaname='public' and tablename='budgeter_transactions' and policyname='Users can delete own budgeter transactions') then
    create policy "Users can delete own budgeter transactions" on public.budgeter_transactions
      for delete to authenticated using ((select auth.uid()) = user_id);
  end if;

  -- Recurring skips
  if not exists (select 1 from pg_policies where schemaname='public' and tablename='budgeter_recurring_skips' and policyname='Users can view own budgeter recurring skips') then
    create policy "Users can view own budgeter recurring skips" on public.budgeter_recurring_skips
      for select to authenticated using ((select auth.uid()) = user_id);
  end if;
  if not exists (select 1 from pg_policies where schemaname='public' and tablename='budgeter_recurring_skips' and policyname='Users can insert own budgeter recurring skips') then
    create policy "Users can insert own budgeter recurring skips" on public.budgeter_recurring_skips
      for insert to authenticated with check ((select auth.uid()) = user_id);
  end if;
  if not exists (select 1 from pg_policies where schemaname='public' and tablename='budgeter_recurring_skips' and policyname='Users can delete own budgeter recurring skips') then
    create policy "Users can delete own budgeter recurring skips" on public.budgeter_recurring_skips
      for delete to authenticated using ((select auth.uid()) = user_id);
  end if;
end
$do$;

-- ── 8. Role Grants ────────────────────────────────────────────────────────────

grant select, insert, update, delete on public.budgeter_wallets to authenticated;
grant select, insert, update, delete on public.budgeter_labels to authenticated;
grant select, insert, update, delete on public.budgeter_recurring_items to authenticated;
grant select, insert, update, delete on public.budgeter_transactions to authenticated;
grant select, insert, delete on public.budgeter_recurring_skips to authenticated;
