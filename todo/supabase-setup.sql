-- Run this SQL once in the existing Supabase project's SQL Editor.
-- It creates separate tables and does not change the shopping-list table.

create table if not exists public.todo_items (
  id uuid primary key default gen_random_uuid(),
  list_id uuid not null,
  name text not null,
  due_date date,
  status text not null default 'active' check (status in ('active', 'completed')),
  recurring_id uuid,
  sort_order bigint not null default 0,
  created_at timestamptz not null default now()
);

create table if not exists public.todo_recurring (
  id uuid primary key default gen_random_uuid(),
  list_id uuid not null,
  name text not null,
  next_date date not null,
  interval_days integer not null check (interval_days between 1 and 366),
  created_at timestamptz not null default now()
);

create index if not exists todo_items_list_status_idx
  on public.todo_items (list_id, status, due_date, sort_order);
create index if not exists todo_items_recurring_idx
  on public.todo_items (recurring_id);
create index if not exists todo_recurring_list_date_idx
  on public.todo_recurring (list_id, next_date);

alter table public.todo_items enable row level security;
alter table public.todo_recurring enable row level security;

grant select, insert, update, delete on public.todo_items to anon, authenticated;
grant select, insert, update, delete on public.todo_recurring to anon, authenticated;

drop policy if exists "todo items select" on public.todo_items;
create policy "todo items select" on public.todo_items for select to anon, authenticated
using (list_id::text = (current_setting('request.headers', true)::jsonb ->> 'x-list-key'));
drop policy if exists "todo items insert" on public.todo_items;
create policy "todo items insert" on public.todo_items for insert to anon, authenticated
with check (list_id::text = (current_setting('request.headers', true)::jsonb ->> 'x-list-key'));
drop policy if exists "todo items update" on public.todo_items;
create policy "todo items update" on public.todo_items for update to anon, authenticated
using (list_id::text = (current_setting('request.headers', true)::jsonb ->> 'x-list-key'))
with check (list_id::text = (current_setting('request.headers', true)::jsonb ->> 'x-list-key'));
drop policy if exists "todo items delete" on public.todo_items;
create policy "todo items delete" on public.todo_items for delete to anon, authenticated
using (list_id::text = (current_setting('request.headers', true)::jsonb ->> 'x-list-key'));

drop policy if exists "todo recurring select" on public.todo_recurring;
create policy "todo recurring select" on public.todo_recurring for select to anon, authenticated
using (list_id::text = (current_setting('request.headers', true)::jsonb ->> 'x-list-key'));
drop policy if exists "todo recurring insert" on public.todo_recurring;
create policy "todo recurring insert" on public.todo_recurring for insert to anon, authenticated
with check (list_id::text = (current_setting('request.headers', true)::jsonb ->> 'x-list-key'));
drop policy if exists "todo recurring update" on public.todo_recurring;
create policy "todo recurring update" on public.todo_recurring for update to anon, authenticated
using (list_id::text = (current_setting('request.headers', true)::jsonb ->> 'x-list-key'))
with check (list_id::text = (current_setting('request.headers', true)::jsonb ->> 'x-list-key'));
drop policy if exists "todo recurring delete" on public.todo_recurring;
create policy "todo recurring delete" on public.todo_recurring for delete to anon, authenticated
using (list_id::text = (current_setting('request.headers', true)::jsonb ->> 'x-list-key'));
