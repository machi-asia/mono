-- ==============================================================================
-- Migration: 20261231010000_budgeter_debt_payments.sql
-- Description: Extends public.debts with applied_to_wallet and adds
--              public.debt_payments for flexible partial debt payments
--              integrated into Machi Budgeter (budgeter.machi.asia).
-- ==============================================================================

alter table public.debts
  add column if not exists applied_to_wallet boolean not null default false;

create table if not exists public.debt_payments (
  id uuid primary key default gen_random_uuid(),
  debt_id uuid not null references public.debts(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  amount numeric(12, 2) not null check (amount > 0),
  date date not null default current_date,
  note text not null default '' check (length(note) <= 500),
  applied_to_wallet boolean not null default true,
  created_at timestamptz not null default timezone('utc'::text, now())
);

create index if not exists idx_debt_payments_debt
  on public.debt_payments (debt_id, date desc, created_at desc);

create index if not exists idx_debt_payments_user
  on public.debt_payments (user_id, date desc);

alter table public.debt_payments enable row level security;

do $do$
begin
  if not exists (
    select 1 from pg_policies
    where schemaname = 'public' and tablename = 'debt_payments' and policyname = 'Users can view own debt payments'
  ) then
    create policy "Users can view own debt payments"
      on public.debt_payments for select to authenticated
      using ((select auth.uid()) = user_id or public.is_admin());
  end if;

  if not exists (
    select 1 from pg_policies
    where schemaname = 'public' and tablename = 'debt_payments' and policyname = 'Users can insert own debt payments'
  ) then
    create policy "Users can insert own debt payments"
      on public.debt_payments for insert to authenticated
      with check ((select auth.uid()) = user_id or public.is_admin());
  end if;

  if not exists (
    select 1 from pg_policies
    where schemaname = 'public' and tablename = 'debt_payments' and policyname = 'Users can update own debt payments'
  ) then
    create policy "Users can update own debt payments"
      on public.debt_payments for update to authenticated
      using ((select auth.uid()) = user_id or public.is_admin())
      with check ((select auth.uid()) = user_id or public.is_admin());
  end if;

  if not exists (
    select 1 from pg_policies
    where schemaname = 'public' and tablename = 'debt_payments' and policyname = 'Users can delete own debt payments'
  ) then
    create policy "Users can delete own debt payments"
      on public.debt_payments for delete to authenticated
      using ((select auth.uid()) = user_id or public.is_admin());
  end if;
end
$do$;

grant select, insert, update, delete on public.debt_payments to authenticated;
