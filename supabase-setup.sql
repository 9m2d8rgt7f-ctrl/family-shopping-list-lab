-- Run this once in Supabase SQL Editor.
create table if not exists public.shopping_items (
  id uuid primary key default gen_random_uuid(),
  list_id uuid not null,
  name text not null,
  checked boolean not null default false,
  status text not null default 'active' check (status in ('active', 'completed')),
  sort_order bigint not null default 0,
  created_at timestamptz not null default now()
);

create index if not exists shopping_items_list_order_idx
  on public.shopping_items (list_id, sort_order, created_at);

alter table public.shopping_items enable row level security;

grant select, insert, update, delete on public.shopping_items to anon, authenticated;

-- The shared list UUID is sent as an x-list-key request header.
-- This prevents unrelated list IDs from reading or changing this list.
-- It is a shared-link access token, not individual user authentication.
drop policy if exists "family list select" on public.shopping_items;
create policy "family list select"
  on public.shopping_items for select to anon, authenticated
  using (list_id::text = (current_setting('request.headers', true)::jsonb ->> 'x-list-key'));

drop policy if exists "family list insert" on public.shopping_items;
create policy "family list insert"
  on public.shopping_items for insert to anon, authenticated
  with check (list_id::text = (current_setting('request.headers', true)::jsonb ->> 'x-list-key'));

drop policy if exists "family list update" on public.shopping_items;
create policy "family list update"
  on public.shopping_items for update to anon, authenticated
  using (list_id::text = (current_setting('request.headers', true)::jsonb ->> 'x-list-key'))
  with check (list_id::text = (current_setting('request.headers', true)::jsonb ->> 'x-list-key'));

drop policy if exists "family list delete" on public.shopping_items;
create policy "family list delete"
  on public.shopping_items for delete to anon, authenticated
  using (list_id::text = (current_setting('request.headers', true)::jsonb ->> 'x-list-key'));