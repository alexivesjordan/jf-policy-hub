-- Shared Sales Pulse quote list. Every rep with sales access can read every quote.
-- Display columns are copied off the payload so the list does not depend on a live Cin7 call.
-- Cin7 is never written. Rollback: supabase/rollbacks/20261215140000_sales_quote_board_down.sql

create or replace function ops.quote_numeric(p_text text)
returns numeric
language plpgsql
immutable
set search_path = pg_catalog
as $$
begin
  if p_text is null or btrim(p_text) = '' then
    return null;
  end if;
  return btrim(p_text)::numeric;
exception when others then
  return null;
end;
$$;

revoke all on function ops.quote_numeric(text) from public, anon, authenticated;

create or replace function ops.quote_line_is_product(p_line jsonb)
returns boolean
language sql
immutable
set search_path = pg_catalog
as $$
  select coalesce(
    p_line->>'sku' ~ '^[A-Za-z][A-Za-z0-9-]{2,}$'
    and p_line->>'sku' !~* '^SO-[0-9]+$'
    and (coalesce(p_line->>'sku', '') || ' ' || coalesce(p_line->>'description', '')) !~* '(picking error|sales order totals?|order totals?|sub-?totals?|grand totals?|discount|carriage|delivery charge|shipping|labour|labor|call-?out|service charge|installation charge)',
    false
  );
$$;

revoke all on function ops.quote_line_is_product(jsonb) from public, anon, authenticated;

create or replace function ops.quote_order_weight(p_payload jsonb)
returns numeric
language plpgsql
stable
set search_path = pg_catalog, ops
as $$
declare
  v_explicit numeric;
  v_missing boolean;
  v_sum numeric;
begin
  v_explicit := ops.quote_numeric(p_payload->>'orderWeightKg');
  if v_explicit is not null and v_explicit > 0 then
    return round(v_explicit, 1);
  end if;
  if jsonb_typeof(p_payload->'lines') is distinct from 'array' then
    return null;
  end if;
  select exists (
    select 1
    from jsonb_array_elements(p_payload->'lines') as line
    where ops.quote_line_is_product(line)
      and coalesce(ops.quote_numeric(line->>'unitWeightKg'), 0) <= 0
  ) into v_missing;
  if v_missing then
    return null;
  end if;
  select round(sum(ops.quote_numeric(line->>'unitWeightKg') * coalesce(ops.quote_numeric(line->>'qty'), 0)), 1)
  into v_sum
  from jsonb_array_elements(p_payload->'lines') as line
  where ops.quote_line_is_product(line);
  if v_sum is null or v_sum <= 0 then
    return null;
  end if;
  return v_sum;
end;
$$;

revoke all on function ops.quote_order_weight(jsonb) from public, anon, authenticated;

create or replace function ops.sales_quote_status(p_install_status text, p_expires timestamptz)
returns text
language sql
stable
set search_path = pg_catalog
as $$
  select case
    when p_install_status is null then
      case when p_expires is not null and p_expires < now() then 'expired' else 'quoted' end
    when p_install_status in ('booked', 'scheduled', 'awaiting_access') then 'form_sent'
    when p_install_status = 'ready' then 'form_done'
    else p_install_status
  end;
$$;

revoke all on function ops.sales_quote_status(text, timestamptz) from public, anon, authenticated;

alter table ops.install_quotes
  add column if not exists customer_name text,
  add column if not exists order_value numeric(14,2),
  add column if not exists install_price numeric(14,2),
  add column if not exists order_weight numeric(12,3),
  add column if not exists quote_kind text not null default 'install';

alter table ops.install_quotes
  drop constraint if exists install_quotes_quote_kind_check;

alter table ops.install_quotes
  add constraint install_quotes_quote_kind_check
  check (quote_kind in ('install', 'ppm', 'combined'));

comment on column ops.install_quotes.customer_name is
  'Customer name copied from the quote payload, or filled later from a Cin7 read.';
comment on column ops.install_quotes.order_value is
  'Goods net copied from the quote payload, or filled later from a Cin7 read.';
comment on column ops.install_quotes.install_price is
  'Customer install price copied from the quote payload.';
comment on column ops.install_quotes.order_weight is
  'Order weight in kilograms. Null when a product weight is missing.';
comment on column ops.install_quotes.quote_kind is
  'install, ppm, or combined.';

update ops.install_quotes
set customer_name = nullif(btrim(payload->>'customerName'), ''),
    order_value = ops.quote_numeric(payload->>'goodsNet'),
    install_price = ops.quote_numeric(payload->>'installPrice'),
    order_weight = ops.quote_order_weight(payload),
    quote_kind = case
      when nullif(btrim(coalesce(payload->>'serviceQuoteId', '')), '') is not null then 'combined'
      when payload->>'quoteKind' in ('install', 'ppm', 'combined') then payload->>'quoteKind'
      else 'install'
    end;

create index if not exists install_quotes_list_created_idx
  on ops.install_quotes (created_at desc);

create index if not exists install_quotes_list_owner_idx
  on ops.install_quotes (owner_user_id);

-- Plain insert. ON CONFLICT (install_id, resource_id, day) errors when that
-- unique index is not on the database, which refuses every short booking.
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
      values (p_install, v_id, v_day);
    end loop;
  end loop;
  return ops.resource_json(p_ids);
exception
  when unique_violation then
    raise exception 'app: Those engineers or vans are no longer free. Choose another start date.';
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
  v_kind text;
  v_name text;
  v_value numeric;
  v_price numeric;
  v_weight numeric;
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
  v_kind := case
    when p_payload->>'quoteKind' in ('install', 'ppm', 'combined') then p_payload->>'quoteKind'
    when nullif(btrim(coalesce(p_payload->>'serviceQuoteId', '')), '') is not null then 'combined'
    else 'install'
  end;
  v_name := nullif(btrim(coalesce(p_payload->>'customerName', '')), '');
  v_value := ops.quote_numeric(p_payload->>'goodsNet');
  v_price := ops.quote_numeric(p_payload->>'installPrice');
  v_weight := ops.quote_order_weight(p_payload);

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
        customer_name = v_name,
        order_value = v_value,
        install_price = v_price,
        order_weight = v_weight,
        quote_kind = v_kind,
        expires_at = now() + interval '7 days',
        updated_at = now()
    where id = v_id;
    return v_id;
  end if;

  insert into ops.install_quotes (
    created_by, order_number, payload, access_answers,
    customer_name, order_value, install_price, order_weight, quote_kind,
    expires_at, updated_at
  )
  values (
    auth.uid(), v_order, coalesce(p_payload, '{}'::jsonb), v_access,
    v_name, v_value, v_price, v_weight, v_kind,
    now() + interval '7 days', now()
  )
  returning id into v_id;
  return v_id;
end;
$$;

revoke all on function public.install_save_quote(text, jsonb) from public, anon;
grant execute on function public.install_save_quote(text, jsonb) to authenticated, service_role;

create or replace function ops.sales_quote_can_read()
returns void
language plpgsql
stable
set search_path = ops, public
as $$
begin
  if ops.is_field_engineer() then
    raise exception 'app: You cannot see install quotes.';
  end if;
  if not (
    public.workspace_can('sales', 'view')
    or public.workspace_can('operations', 'view')
  ) then
    raise exception 'app: You cannot see install quotes.';
  end if;
  if auth.uid() is null then
    raise exception 'app: You need to be signed in.';
  end if;
end;
$$;

revoke all on function ops.sales_quote_can_read() from public, anon, authenticated;

create or replace function public.sales_quote_board()
returns jsonb
language plpgsql
stable
security definer
set search_path = ops, public
as $$
begin
  perform ops.sales_quote_can_read();
  return coalesce((
    select jsonb_agg(item)
    from (
      select jsonb_build_object(
        'id', q.id,
        'orderNumber', q.order_number,
        'customerName', coalesce(q.customer_name, ''),
        'orderValue', q.order_value,
        'installPrice', q.install_price,
        'orderWeight', q.order_weight,
        'createdAt', q.created_at,
        'status', ops.sales_quote_status(i.status, q.expires_at),
        'assigneeId', coalesce(q.owner_user_id, q.created_by),
        'assigneeName', coalesce(nullif(btrim(p.full_name), ''), ''),
        'installId', i.id,
        'kind', q.quote_kind,
        'source', 'install'
      ) as item
      from ops.install_quotes q
      left join ops.installs i on i.id = coalesce(
        q.install_id,
        (select latest.id from ops.installs latest where latest.quote_id = q.id order by latest.created_at desc limit 1)
      )
      left join public.profiles p on p.id = coalesce(q.owner_user_id, q.created_by)
      union all
      select jsonb_build_object(
        'id', s.id,
        'orderNumber', s.quote_number,
        'customerName', coalesce(s.customer_name, ''),
        'orderValue', ops.quote_numeric(s.audit->>'goodsNetFromLines'),
        'installPrice', null,
        'orderWeight', null,
        'createdAt', s.created_at,
        'status', 'quoted',
        'assigneeId', s.created_by,
        'assigneeName', coalesce(nullif(btrim(p.full_name), ''), ''),
        'installId', null,
        'kind', 'ppm',
        'source', 'service'
      )
      from ops.service_quotes s
      left join public.profiles p on p.id = s.created_by
      where not exists (
        select 1 from ops.install_quotes q
        where q.payload->>'serviceQuoteId' = s.id::text
      )
    ) rows
  ), '[]'::jsonb);
end;
$$;

comment on function public.sales_quote_board() is
  'Every install quote and standalone PPM quote for anyone who can open Sales Pulse.';

revoke all on function public.sales_quote_board() from public, anon;
grant execute on function public.sales_quote_board() to authenticated, service_role;

create or replace function public.sales_quote_read(p_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ops, public
as $$
declare
  v_quote ops.install_quotes%rowtype;
  v_install ops.installs%rowtype;
  v_service jsonb;
  v_assignee uuid;
  v_name text;
  v_status text;
begin
  perform ops.sales_quote_can_read();
  select * into v_quote from ops.install_quotes where id = p_id;
  if v_quote.id is not null then
    select * into v_install
    from ops.installs
    where id = coalesce(
      v_quote.install_id,
      (select latest.id from ops.installs latest where latest.quote_id = v_quote.id order by latest.created_at desc limit 1)
    );
    v_status := ops.sales_quote_status(v_install.status, v_quote.expires_at);
    v_assignee := coalesce(v_quote.owner_user_id, v_quote.created_by);
    select nullif(btrim(full_name), '') into v_name from public.profiles where id = v_assignee;
    if coalesce(v_quote.payload->>'serviceQuoteId', '') ~* '^[0-9a-f-]{36}$' then
      select jsonb_build_object('id', s.id, 'sites', coalesce(s.prices->'sites', '[]'::jsonb))
      into v_service
      from ops.service_quotes s
      where s.id = (v_quote.payload->>'serviceQuoteId')::uuid;
    end if;
    return jsonb_build_object(
      'id', v_quote.id,
      'orderNumber', v_quote.order_number,
      'customerName', coalesce(v_quote.customer_name, ''),
      'orderValue', v_quote.order_value,
      'installPrice', v_quote.install_price,
      'orderWeight', v_quote.order_weight,
      'createdAt', v_quote.created_at,
      'status', v_status,
      'assigneeId', v_assignee,
      'assigneeName', coalesce(v_name, ''),
      'installId', v_install.id,
      'kind', v_quote.quote_kind,
      'source', 'install',
      'access', v_quote.access_answers,
      'warranty', v_quote.payload->'warranty',
      'service', v_service,
      'contactEmail', nullif(btrim(coalesce(v_quote.payload->>'contactEmail', '')), ''),
      'installDays', greatest(coalesce(ops.quote_numeric(v_quote.payload->>'totalDays')::integer, 1), 1),
      'localSite', ops.install_quote_is_local(v_quote.payload),
      'siteAddress', nullif(btrim(coalesce(v_quote.payload->>'siteAddress', '')), ''),
      'segment', nullif(btrim(coalesce(v_quote.payload->>'segment', '')), ''),
      'canBook', public.workspace_can('sales', 'edit')
        and (
          v_quote.created_by = auth.uid()
          or v_quote.owner_user_id = auth.uid()
          or public.workspace_is_admin()
          or public.workspace_can('operations', 'edit')
        )
        and (v_install.id is null or v_install.status in ('cancelled', 'completed'))
    );
  end if;

  select jsonb_build_object(
    'id', s.id,
    'orderNumber', s.quote_number,
    'customerName', coalesce(s.customer_name, ''),
    'orderValue', ops.quote_numeric(s.audit->>'goodsNetFromLines'),
    'installPrice', null,
    'orderWeight', null,
    'createdAt', s.created_at,
    'status', 'quoted',
    'assigneeId', s.created_by,
    'assigneeName', coalesce(nullif(btrim(p.full_name), ''), ''),
    'installId', null,
    'kind', 'ppm',
    'source', 'service',
    'access', null,
    'warranty', null,
    'service', jsonb_build_object('id', s.id, 'sites', coalesce(s.prices->'sites', '[]'::jsonb)),
    'contactEmail', null,
    'installDays', null,
    'localSite', false,
    'siteAddress', null,
    'segment', null,
    'canBook', false
  )
  into v_service
  from ops.service_quotes s
  left join public.profiles p on p.id = s.created_by
  where s.id = p_id;
  return v_service;
end;
$$;

revoke all on function public.sales_quote_read(uuid) from public, anon;
grant execute on function public.sales_quote_read(uuid) to authenticated, service_role;

create or replace function public.sales_quote_fill_facts(
  p_id uuid,
  p_name text,
  p_value numeric,
  p_weight numeric
)
returns void
language plpgsql
security definer
set search_path = ops, public
as $$
begin
  perform ops.sales_quote_can_read();
  if p_value is not null and (p_value < 0 or p_value > 100000000) then
    raise exception 'app: That order value cannot be saved.';
  end if;
  if p_weight is not null and (p_weight < 0 or p_weight > 1000000) then
    raise exception 'app: That order weight cannot be saved.';
  end if;
  update ops.install_quotes
  set customer_name = coalesce(nullif(btrim(customer_name), ''), nullif(btrim(p_name), '')),
      order_value = coalesce(order_value, p_value),
      order_weight = coalesce(order_weight, p_weight),
      payload = payload || jsonb_strip_nulls(jsonb_build_object(
        'customerName', case when nullif(btrim(payload->>'customerName'), '') is null then nullif(btrim(p_name), '') else null end,
        'goodsNet', case when nullif(btrim(payload->>'goodsNet'), '') is null then p_value else null end,
        'orderWeightKg', case when nullif(btrim(payload->>'orderWeightKg'), '') is null then p_weight else null end
      ))
  where id = p_id;
end;
$$;

comment on function public.sales_quote_fill_facts(uuid, text, numeric, numeric) is
  'Fills blank customer name, order value, and weight from a Cin7 read. Does not overwrite a stored value and does not write to Cin7.';

revoke all on function public.sales_quote_fill_facts(uuid, text, numeric, numeric) from public, anon;
grant execute on function public.sales_quote_fill_facts(uuid, text, numeric, numeric) to authenticated, service_role;
