-- ==============================================================================
-- Migration: 20261130000000_portfolio_reviews.sql
-- Description: Creates public.portfolio_reviews table with RLS, updated_at
--              trigger, index, and role grants for portfolio.machi.asia.
-- ==============================================================================

create table if not exists public.portfolio_reviews (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null unique references auth.users(id) on delete cascade,
  user_name text not null check (length(trim(user_name)) > 0 and length(user_name) <= 120),
  user_avatar text,
  rating integer not null check (rating >= 1 and rating <= 5),
  comment text not null check (length(trim(comment)) > 0 and length(comment) <= 2000),
  created_at timestamptz not null default timezone('utc'::text, now()),
  updated_at timestamptz not null default timezone('utc'::text, now())
);

create index if not exists idx_portfolio_reviews_created_at
  on public.portfolio_reviews (created_at desc);

create or replace function public.portfolio_reviews_set_updated_at()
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

create or replace trigger trg_portfolio_reviews_updated_at
  before update on public.portfolio_reviews
  for each row
  execute function public.portfolio_reviews_set_updated_at();

alter table public.portfolio_reviews enable row level security;

do $do$
begin
  if not exists (select 1 from pg_policies where schemaname='public' and tablename='portfolio_reviews' and policyname='Anyone can view portfolio reviews') then
    create policy "Anyone can view portfolio reviews"
      on public.portfolio_reviews for select
      to anon, authenticated
      using (true);
  end if;
  if not exists (select 1 from pg_policies where schemaname='public' and tablename='portfolio_reviews' and policyname='Authenticated users can insert own portfolio review') then
    create policy "Authenticated users can insert own portfolio review"
      on public.portfolio_reviews for insert
      to authenticated
      with check ((select auth.uid()) = user_id);
  end if;
  if not exists (select 1 from pg_policies where schemaname='public' and tablename='portfolio_reviews' and policyname='Users can update own portfolio review') then
    create policy "Users can update own portfolio review"
      on public.portfolio_reviews for update
      to authenticated
      using ((select auth.uid()) = user_id)
      with check ((select auth.uid()) = user_id);
  end if;
  if not exists (select 1 from pg_policies where schemaname='public' and tablename='portfolio_reviews' and policyname='Owners or admins can delete portfolio reviews') then
    create policy "Owners or admins can delete portfolio reviews"
      on public.portfolio_reviews for delete
      to authenticated
      using ((select auth.uid()) = user_id or public.is_admin());
  end if;
end
$do$;

grant select on public.portfolio_reviews to anon, authenticated;
grant insert, update, delete on public.portfolio_reviews to authenticated;
