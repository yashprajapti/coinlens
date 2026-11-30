-- CoinLens database schema. Paste into Supabase → SQL Editor → New query → Run.
-- Safe to run more than once.

create extension if not exists pgcrypto;

-- Profiles --------------------------------------------------------------------
create table if not exists public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  name text,
  email text,
  plan text not null default 'Free' check (plan in ('Free', 'Pro', 'Elite')),
  watchlist text[] not null default array['BTC','ETH','SOL','BNB','XRP'],
  settings jsonb not null default '{}'::jsonb,
  usage jsonb not null default '{}'::jsonb,
  paper_balance numeric not null default 10000,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Paper trades ------------------------------------------------------------------
create table if not exists public.trades (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  symbol text not null,
  side text not null check (side in ('LONG', 'SHORT')),
  tf text,
  entry numeric not null,
  stop numeric,
  tp1 numeric,
  tp2 numeric,
  tp3 numeric,
  qty numeric not null,
  leverage int not null default 1,
  margin numeric not null,
  status text not null default 'open' check (status in ('open', 'closed')),
  exit_price numeric,
  pnl numeric,
  reason text,
  source text default 'manual',
  confidence int,
  note text,
  opened_at timestamptz not null default now(),
  closed_at timestamptz
);
create index if not exists trades_user_idx on public.trades (user_id, opened_at desc);

-- Saved strategies (backtester) ------------------------------------------------
create table if not exists public.strategies (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  name text not null,
  rules text not null,
  symbol text not null default 'BTC',
  tf text not null default '4h',
  stats jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);
create index if not exists strategies_user_idx on public.strategies (user_id, created_at desc);

-- AI setup journal ---------------------------------------------------------------
create table if not exists public.setups (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  symbol text not null,
  tf text not null,
  action text not null,
  confidence int,
  score numeric,
  entry numeric,
  stop numeric,
  tp1 numeric,
  tp2 numeric,
  tp3 numeric,
  reasons jsonb not null default '[]'::jsonb,
  status text not null default 'open',
  created_at timestamptz not null default now(),
  resolved_at timestamptz
);
create index if not exists setups_user_idx on public.setups (user_id, created_at desc);

-- Row Level Security: every user sees only their own rows ------------------------
alter table public.profiles enable row level security;
alter table public.trades enable row level security;
alter table public.strategies enable row level security;
alter table public.setups enable row level security;

drop policy if exists "own profile select" on public.profiles;
drop policy if exists "own profile insert" on public.profiles;
drop policy if exists "own profile update" on public.profiles;
create policy "own profile select" on public.profiles for select using (auth.uid() = id);
create policy "own profile insert" on public.profiles for insert with check (auth.uid() = id);
create policy "own profile update" on public.profiles for update using (auth.uid() = id);

drop policy if exists "own trades" on public.trades;
create policy "own trades" on public.trades for all using (auth.uid() = user_id) with check (auth.uid() = user_id);
drop policy if exists "own strategies" on public.strategies;
create policy "own strategies" on public.strategies for all using (auth.uid() = user_id) with check (auth.uid() = user_id);
drop policy if exists "own setups" on public.setups;
create policy "own setups" on public.setups for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

-- Create a profile automatically for every new account ---------------------------
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.profiles (id, name, email)
  values (new.id, coalesce(new.raw_user_meta_data ->> 'full_name', new.raw_user_meta_data ->> 'name', split_part(new.email, '@', 1)), new.email)
  on conflict (id) do nothing;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- Keep updated_at fresh -----------------------------------------------------------
create or replace function public.touch_updated_at()
returns trigger language plpgsql as $$
begin
  new.updated_at = now();
  return new;
end;
$$;
drop trigger if exists profiles_touch on public.profiles;
create trigger profiles_touch before update on public.profiles
  for each row execute function public.touch_updated_at();

-- Backfill profiles for accounts created before this script ran
insert into public.profiles (id, name, email)
select u.id, coalesce(u.raw_user_meta_data ->> 'full_name', split_part(u.email, '@', 1)), u.email
from auth.users u
on conflict (id) do nothing;
-- CoinLens v5 — live signals (public track record) + server alerts.
-- Paste into Supabase → SQL Editor → New query → Run. Safe to run more than once.

create table if not exists public.signals (
  id text primary key,                         -- SYMBOL:tf:bar-open-unix
  symbol text not null,
  tf text not null,
  side text not null check (side in ('LONG', 'SHORT')),
  tier text not null default 'good',
  entry numeric not null,
  stop numeric not null,
  tp1 numeric not null,
  tp2 numeric not null,
  risk numeric not null,
  bar_time timestamptz not null,
  created_at timestamptz not null default now(),
  status text not null default 'open' check (status in ('open', 'tp1', 'tp2', 'sl', 'be', 'time')),
  result_r numeric,
  closed_at timestamptz,
  updated_at timestamptz not null default now()
);
create index if not exists signals_time_idx on public.signals (bar_time desc);
create index if not exists signals_open_idx on public.signals (status) where status in ('open', 'tp1');

alter table public.signals enable row level security;
drop policy if exists "signals are public" on public.signals;
create policy "signals are public" on public.signals for select using (true);
-- inserts / updates happen only from the server scanner with the service-role key (bypasses RLS)
