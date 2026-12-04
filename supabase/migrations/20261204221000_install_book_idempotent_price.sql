-- Booking stays one transaction. A repeat of the same date and warranty returns the
-- install that already exists. A shown price that no longer matches the draft is refused.
-- Rollback: supabase/release/install-book-guard/rollback.sql

create or replace function ops.install_quote_price_matches(p_payload jsonb, p_expected jsonb)
returns boolean
language sql
stable
as $$
  select ops.install_money_same(p_payload->>'installPrice', p_expected->>'installPrice')
     and ops.install_money_same(p_payload->>'goodsNet', p_expected->>'goodsNet')
     and ops.install_money_same(p_payload->>'orderNet', p_expected->>'orderNet')
     and ops.install_lines_match(p_payload->'lines', p_expected->'lines');
$$;

create or replace function ops.install_money_same(p_left text, p_right text)
returns boolean
language sql
stable
as $$
  select nullif(btrim(coalesce(p_left, '')), '')::numeric
      is not distinct from nullif(btrim(coalesce(p_right, '')), '')::numeric;
$$;

create or replace function ops.install_lines_match(p_left jsonb, p_right jsonb)
returns boolean
language sql
stable
as $$
  with norm as (
    select side, coalesce(jsonb_agg(
      jsonb_build_object(
        'sku', coalesce(line->>'sku', ''),
        'qty', round(coalesce(nullif(line->>'qty', '')::numeric, 0), 4),
        'net', case
          when nullif(line->>'lineNet', '') is null then null
          else round((line->>'lineNet')::numeric, 2)
        end
      )
      order by coalesce(line->>'sku', ''), coalesce(nullif(line->>'qty', '')::numeric, 0), coalesce(nullif(line->>'lineNet', '')::numeric, 0)
    ), '[]'::jsonb) as lines
    from (
      select 'left' as side, line
      from jsonb_array_elements(coalesce(p_left, '[]'::jsonb)) line
      union all
      select 'right', line
      from jsonb_array_elements(coalesce(p_right, '[]'::jsonb)) line
    ) rows
    group by side
  )
  select coalesce((select lines from norm where side = 'left'), '[]'::jsonb)
      = coalesce((select lines from norm where side = 'right'), '[]'::jsonb);
$$;

revoke all on function ops.install_quote_price_matches(jsonb, jsonb) from public, anon, authenticated;
revoke all on function ops.install_money_same(text, text) from public, anon, authenticated;
revoke all on function ops.install_lines_match(jsonb, jsonb) from public, anon, authenticated;

drop function if exists public.install_book(uuid, date, text);

create or replace function public.install_book(p_quote_id uuid, p_start date, p_warranty text, p_expected jsonb default null)
returns jsonb
language plpgsql
security definer
set search_path = ops, public
as $$
declare
  v_quote ops.install_quotes%rowtype;
  v_payload jsonb;
  v_weekends boolean := false;
  v_total integer;
  v_days date[];
  v_ids uuid[];
  v_install uuid;
  v_end date;
  v_option text := nullif(p_warranty, 'none');
  v_price numeric;
  v_resources jsonb;
  v_requirements jsonb;
  v_existing ops.installs%rowtype;
  v_block text;
  v_rebook boolean := false;
begin
  if ops.is_field_engineer() then
    raise exception 'app: You cannot book an install.';
  end if;
  if not (public.workspace_can('sales', 'edit') or public.workspace_can('operations', 'edit')) then
    raise exception 'app: You cannot book an install.';
  end if;
  select * into v_quote from ops.install_quotes where id = p_quote_id for update;
  if v_quote.id is null then
    raise exception 'app: Price the order before booking.';
  end if;
  if v_quote.install_id is not null then
    select * into v_existing from ops.installs where id = v_quote.install_id for update;
    if v_existing.status = 'quoting' then
      raise exception 'app: That order is out for a subcontractor quote.';
    end if;
    if v_existing.id is not null and v_existing.status not in ('cancelled', 'completed') then
      v_rebook := true;
    end if;
  end if;

  if v_rebook
     and v_existing.start_on = p_start
     and v_existing.warranty_option is not distinct from v_option
  then
    return public.install_read(v_existing.id) || jsonb_build_object('alreadyBooked', true);
  end if;
  select other.status into v_block
  from ops.installs other
  where other.id is distinct from v_quote.install_id
    and other.status not in ('cancelled', 'completed')
    and ops.install_order_key(other.order_number) is not null
    and ops.install_order_key(other.order_number) = ops.install_order_key(v_quote.order_number)
  order by case when other.status = 'quoting' then 0 else 1 end
  limit 1;
  if v_block = 'quoting' then
    raise exception 'app: That order is out for a subcontractor quote.';
  end if;
  if v_block is not null then
    raise exception 'app: That order is already booked.';
  end if;
  if v_quote.created_by is distinct from auth.uid() and not public.workspace_is_admin() and not public.workspace_can('operations', 'edit') then
    raise exception 'app: You cannot book that quote.';
  end if;
  v_payload := v_quote.payload;
  if p_expected is not null and not ops.install_quote_price_matches(v_payload, p_expected) then
    raise exception 'app: The price changed. Review it, then book again.';
  end if;
  v_total := greatest(coalesce((v_payload->>'totalDays')::integer, 1), 1);
  select coalesce(array_agg(day order by day), '{}') into v_days
  from ops.install_working_days(p_start, v_total, v_weekends) as day;
  if coalesce(array_length(v_days, 1), 0) < v_total or v_days[1] is distinct from p_start then
    raise exception 'app: Choose a weekday start date.';
  end if;
  if v_rebook then
    delete from ops.install_reservations where install_id = v_existing.id;
  end if;
  v_requirements := coalesce(v_payload->'requirements', '{}'::jsonb);
  v_ids := ops.pick_install_resources(
    v_days,
    greatest(coalesce((v_requirements->>'installers')::integer, 1), 1),
    greatest(coalesce((v_requirements->>'licensedDrivers')::integer, 0), 0),
    coalesce(v_requirements->>'vanSize', 'small'),
    greatest(coalesce((v_requirements->>'vanCount')::integer, 1), 1),
    coalesce((v_requirements->>'stairClimber')::boolean, false)
  );
  if v_ids is null then
    raise exception 'app: Those engineers or vans are no longer free. Choose another start date.';
  end if;
  if v_option is not null and v_option not in ('annual', 'twice_yearly', 'extension', 'annual_bundle', 'twice_yearly_bundle') then
    raise exception 'app: Choose a warranty option from the priced quote.';
  end if;
  v_price := case v_option
    when 'annual' then (v_payload #>> '{warranty,annual}')::numeric
    when 'twice_yearly' then (v_payload #>> '{warranty,twice}')::numeric
    when 'extension' then (v_payload #>> '{warranty,extension}')::numeric
    when 'annual_bundle' then (v_payload #>> '{warranty,annualBundle}')::numeric
    when 'twice_yearly_bundle' then (v_payload #>> '{warranty,twiceBundle}')::numeric
    else null
  end;
  if v_option is not null and v_price is null then
    raise exception 'app: That warranty option was not priced.';
  end if;
  v_end := v_days[array_length(v_days, 1)];
  if v_rebook then
    v_resources := ops.hold_install_resources(v_existing.id, v_ids, v_days);
    update ops.installs set
      goods_net = (v_payload->>'goodsNet')::numeric,
      install_price = (v_payload->>'installPrice')::numeric,
      warranty_option = v_option,
      warranty_price = v_price,
      start_on = p_start,
      end_on = v_end,
      resources = v_resources,
      updated_at = now()
    where id = v_existing.id;
    perform ops.sync_install_prep(v_existing.id);
    return public.install_read(v_existing.id);
  end if;
  insert into ops.installs (
    quote_id, order_number, goods_net, install_price, warranty_option, warranty_price,
    start_on, end_on, customer_name, contact_name, contact_email, contact_phone, site_address,
    status, booking_rep_id, service_quote_id, proposal_path,
    flags, hq_build, site_install, crew, van_size, van_count, lines, cin7_sale_id, cin7_customer_id
  ) values (
    v_quote.id, v_quote.order_number,
    (v_payload->>'goodsNet')::numeric, (v_payload->>'installPrice')::numeric,
    v_option, v_price, p_start, v_end,
    coalesce(v_payload->>'customerName', ''),
    v_payload->>'contactName', v_payload->>'contactEmail', v_payload->>'contactPhone', v_payload->>'siteAddress',
    'booked', auth.uid(),
    nullif(v_payload->>'serviceQuoteId', '')::uuid, v_payload->>'proposalPath',
    coalesce(v_payload->'flags', '[]'::jsonb),
    coalesce(v_payload->'hqBuild', '{}'::jsonb),
    coalesce(v_payload->'siteInstall', '{}'::jsonb),
    greatest(coalesce((v_requirements->>'installers')::integer, 1), 1),
    coalesce(v_requirements->>'vanSize', 'small'),
    greatest(coalesce((v_requirements->>'vanCount')::integer, 1), 1),
    coalesce(v_payload->'lines', '[]'::jsonb),
    v_payload->>'cin7SaleId', v_payload->>'cin7CustomerId'
  ) returning id into v_install;
  v_resources := ops.hold_install_resources(v_install, v_ids, v_days);
  update ops.installs set resources = v_resources where id = v_install;
  update ops.install_quotes set install_id = v_install where id = v_quote.id;
  perform ops.sync_install_prep(v_install);
  return public.install_read(v_install);
end;
$$;


create or replace function public.install_quote_booking_snapshot(p_quote uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ops, public
as $$
declare
  v_quote ops.install_quotes%rowtype;
begin
  if ops.is_field_engineer() then
    raise exception 'app: You cannot book an install.';
  end if;
  if not (public.workspace_can('sales', 'view') or public.workspace_can('operations', 'view')) then
    raise exception 'app: You cannot see that quote.';
  end if;
  select * into v_quote from ops.install_quotes where id = p_quote;
  if v_quote.id is null then
    raise exception 'app: Price the order before booking.';
  end if;
  if v_quote.created_by is distinct from auth.uid()
     and v_quote.owner_user_id is distinct from auth.uid()
     and not public.workspace_is_admin()
     and not public.workspace_can('operations', 'view') then
    raise exception 'app: You cannot see that quote.';
  end if;
  return jsonb_build_object(
    'orderNumber', v_quote.order_number,
    'installPrice', nullif(v_quote.payload->>'installPrice', '')::numeric,
    'goodsNet', nullif(v_quote.payload->>'goodsNet', '')::numeric,
    'orderNet', nullif(v_quote.payload->>'orderNet', '')::numeric,
    'lines', coalesce(v_quote.payload->'lines', '[]'::jsonb),
    'segment', v_quote.payload->>'segment',
    'cin7CustomerId', v_quote.payload->>'cin7CustomerId',
    'customerName', coalesce(v_quote.payload->>'customerName', ''),
    'source', v_quote.payload->>'source'
  );
end;
$$;

revoke all on function public.install_quote_booking_snapshot(uuid) from public, anon;
grant execute on function public.install_quote_booking_snapshot(uuid) to authenticated, service_role;

revoke all on function public.install_book(uuid, date, text, jsonb) from public, anon;
grant execute on function public.install_book(uuid, date, text, jsonb) to authenticated, service_role;
