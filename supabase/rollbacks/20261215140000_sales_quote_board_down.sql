-- Rolls back the shared quote list columns and functions.
-- Drops the copied customer name, order value, install price, order weight, and quote kind.
-- Quote payloads stay. A name or weight that was only stored in those columns is removed.
-- Restores install_save_quote and hold_install_resources to the versions from
-- 20261214163000 and 20261214221006.

drop function if exists public.sales_quote_fill_facts(uuid, text, numeric, numeric);
drop function if exists public.sales_quote_read(uuid);
drop function if exists public.sales_quote_board();
drop function if exists ops.sales_quote_can_read();
drop function if exists ops.sales_quote_status(text, timestamptz);
drop function if exists ops.quote_order_weight(jsonb);
drop function if exists ops.quote_line_is_product(jsonb);
drop function if exists ops.quote_numeric(text);

alter table ops.install_quotes
  drop constraint if exists install_quotes_quote_kind_check;

alter table ops.install_quotes
  drop column if exists quote_kind,
  drop column if exists order_weight,
  drop column if exists install_price,
  drop column if exists order_value,
  drop column if exists customer_name;

drop index if exists ops.install_quotes_list_created_idx;
drop index if exists ops.install_quotes_list_owner_idx;

create or replace function ops.hold_install_resources(p_install uuid, p_ids uuid[], p_days date[])
returns jsonb
language plpgsql
set search_path = ops, public
as $$
declare
  v_id uuid;
  v_day date;
begin
  if p_ids is null then
    return '[]'::jsonb;
  end if;
  perform 1 from ops.resources where id = any (p_ids) order by id for update;
  foreach v_id in array p_ids loop
    foreach v_day in array coalesce(p_days, '{}'::date[]) loop
      insert into ops.install_reservations (install_id, resource_id, day)
      values (p_install, v_id, v_day)
      on conflict (install_id, resource_id, day) do nothing;
    end loop;
  end loop;
  return ops.resource_json(p_ids);
end;
$$;

revoke all on function ops.hold_install_resources(uuid, uuid[], date[]) from public, anon, authenticated;

create or replace function public.install_save_quote(p_order_number text, p_payload jsonb)
returns uuid
language plpgsql
security definer
set search_path = ops, public
as $$
declare
  v_id uuid;
  v_order text;
  v_key text;
  v_access jsonb;
begin
  if ops.is_field_engineer() then
    raise exception 'app: You cannot save an install quote.';
  end if;
  if not (public.workspace_can('sales', 'edit') or public.workspace_can('operations', 'edit')) then
    raise exception 'app: You cannot save an install quote.';
  end if;
  v_order := btrim(coalesce(p_order_number, ''));
  v_key := ops.install_order_key(v_order);
  if v_key is null then
    raise exception 'app: Enter an order number.';
  end if;
  if auth.uid() is null then
    raise exception 'app: You need to be signed in.';
  end if;
  v_access := p_payload->'accessAnswers';
  if not ops.access_answers_ready(v_access) then
    raise exception 'app: Answer the access questions before quoting.';
  end if;

  perform pg_advisory_xact_lock(hashtextextended(auth.uid()::text || ':' || v_key, 0));

  select q.id into v_id
  from ops.install_quotes q
  where q.created_by = auth.uid()
    and q.install_id is null
    and ops.install_order_key(q.order_number) = v_key
    and not exists (select 1 from ops.installs i where i.quote_id = q.id)
  order by q.updated_at desc, q.created_at desc
  limit 1
  for update;

  if v_id is not null then
    update ops.install_quotes
    set order_number = v_order,
        payload = coalesce(p_payload, '{}'::jsonb),
        access_answers = v_access,
        expires_at = now() + interval '7 days',
        updated_at = now()
    where id = v_id;
    return v_id;
  end if;

  insert into ops.install_quotes (created_by, order_number, payload, access_answers, expires_at, updated_at)
  values (auth.uid(), v_order, coalesce(p_payload, '{}'::jsonb), v_access, now() + interval '7 days', now())
  returning id into v_id;
  return v_id;
end;
$$;

revoke all on function public.install_save_quote(text, jsonb) from public, anon;
grant execute on function public.install_save_quote(text, jsonb) to authenticated, service_role;
