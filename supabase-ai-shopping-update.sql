-- AI concierge update support for the experimental shopping list.
-- Run this file once in the Supabase SQL Editor for project gxfmvcofiksapvfmjnoa.

create table if not exists public.ai_shopping_update_requests (
  request_id uuid primary key,
  list_id uuid not null,
  applied_at timestamptz not null default now()
);

revoke all on public.ai_shopping_update_requests from public, anon, authenticated;

create or replace function public.apply_ai_shopping_list_update(
  p_list_id uuid,
  p_request_id uuid,
  p_expected_items jsonb,
  p_new_items jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, public, pg_temp
as $$
declare
  v_header_key text;
  v_current_items jsonb;
  v_expected_normalized jsonb;
  v_new_count integer;
begin
  if p_list_id <> '035d1943-3697-4446-a2f7-92006dff1cbe'::uuid then
    raise exception 'Invalid test list ID';
  end if;

  v_header_key := current_setting('request.headers', true)::jsonb ->> 'x-list-key';
  if v_header_key is distinct from p_list_id::text then
    raise exception 'List access key does not match';
  end if;

  if jsonb_typeof(p_expected_items) <> 'array'
     or jsonb_typeof(p_new_items) <> 'array' then
    raise exception 'expected_items and new_items must be arrays';
  end if;

  if exists (
    select 1 from public.ai_shopping_update_requests
    where request_id = p_request_id
  ) then
    return jsonb_build_object('success', true, 'duplicate', true, 'applied', false);
  end if;

  -- Blocks concurrent app writes while comparison and replacement run.
  lock table public.shopping_items in share row exclusive mode;

  select coalesce(
    jsonb_agg(
      jsonb_build_object(
        'id', s.id,
        'name', s.name,
        'checked', s.checked,
        'status', s.status,
        'sort_order', s.sort_order,
        'created_at', s.created_at
      ) order by s.sort_order, s.created_at
    ),
    '[]'::jsonb
  )
  into v_current_items
  from public.shopping_items s
  where s.list_id = p_list_id;

  select coalesce(
    jsonb_agg(
      jsonb_build_object(
        'id', e.id,
        'name', e.name,
        'checked', e.checked,
        'status', e.status,
        'sort_order', e.sort_order,
        'created_at', e.created_at
      ) order by e.ordinality
    ),
    '[]'::jsonb
  )
  into v_expected_normalized
  from jsonb_to_recordset(p_expected_items) with ordinality
    as e(id uuid, name text, checked boolean, status text, sort_order bigint, created_at timestamptz, ordinality bigint);

  if v_current_items <> v_expected_normalized then
    return jsonb_build_object('success', false, 'conflict', true, 'message', 'The list changed after the AI read it. No data was changed.');
  end if;

  if exists (
    select 1
    from jsonb_to_recordset(p_new_items)
      as n(id uuid, name text, checked boolean, status text, sort_order bigint, created_at timestamptz)
    where n.name is null or length(trim(n.name)) = 0
       or n.checked is null
       or n.status is null or n.status not in ('active', 'completed')
       or n.sort_order is null
  ) then
    raise exception 'new_items contains an invalid item';
  end if;

  delete from public.shopping_items where list_id = p_list_id;

  insert into public.shopping_items (id, list_id, name, checked, status, sort_order, created_at)
  select
    coalesce(n.id, gen_random_uuid()),
    p_list_id,
    n.name,
    n.checked,
    n.status,
    n.sort_order,
    coalesce(n.created_at, now())
  from jsonb_to_recordset(p_new_items)
    as n(id uuid, name text, checked boolean, status text, sort_order bigint, created_at timestamptz);

  insert into public.ai_shopping_update_requests(request_id, list_id)
  values (p_request_id, p_list_id);

  select count(*) into v_new_count
  from public.shopping_items where list_id = p_list_id;

  return jsonb_build_object('success', true, 'applied', true, 'count', v_new_count);
end;
$$;

revoke all on function public.apply_ai_shopping_list_update(uuid, uuid, jsonb, jsonb) from public;
grant execute on function public.apply_ai_shopping_list_update(uuid, uuid, jsonb, jsonb) to anon, authenticated;
