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
