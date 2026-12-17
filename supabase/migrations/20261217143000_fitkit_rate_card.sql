-- FitKit rate card, road-distance cache, and subcontractor quote status.
-- Rate card rows are a new pricing version. Missing insurance no longer blocks a send.
-- Rollback: supabase/rollbacks/20261217143000_fitkit_rate_card_down.sql
-- The rollback drops the cache and the rate card column, and restores the previous functions.
-- It does not delete quote rows. Do not apply this to production.

alter table ops.pricing_settings
  add column if not exists rate_card jsonb;

comment on column ops.pricing_settings.rate_card is
  'FitKit per-item rates and travel settings. Null uses the code defaults. A new pricing version keeps the previous card.';

alter table ops.pricing_settings
  drop constraint if exists pricing_settings_rate_card_check;

alter table ops.pricing_settings
  add constraint pricing_settings_rate_card_check
  check (rate_card is null or jsonb_typeof(rate_card) = 'object');

create or replace function ops.copy_pricing_rate_card()
returns trigger
language plpgsql
set search_path = pg_catalog, ops
as $$
begin
  if new.rate_card is null then
    select s.rate_card into new.rate_card
    from ops.pricing_settings s
    order by s.version desc
    limit 1;
  end if;
  return new;
end;
$$;

drop trigger if exists pricing_settings_copy_rate_card on ops.pricing_settings;
create trigger pricing_settings_copy_rate_card
before insert on ops.pricing_settings
for each row execute function ops.copy_pricing_rate_card();

create table if not exists ops.postcode_distance_cache (
  postcode text primary key,
  miles numeric(8,2) not null check (miles >= 0),
  minutes numeric(8,1),
  method text not null,
  verified boolean not null default true,
  updated_at timestamptz not null default now()
);

comment on table ops.postcode_distance_cache is
  'One-way road miles from King''s Lynn for a normalised postcode.';

alter table ops.postcode_distance_cache enable row level security;
revoke all on table ops.postcode_distance_cache from public, anon, authenticated;
grant select, insert, update on table ops.postcode_distance_cache to service_role;

create or replace function public.install_distance_read(p_postcode text)
returns jsonb
language plpgsql
stable
security definer
set search_path = pg_catalog, ops
as $$
declare
  v_row ops.postcode_distance_cache%rowtype;
begin
  if coalesce(auth.role(), '') is distinct from 'service_role' then
    raise exception 'app: You cannot read distances.';
  end if;
  select * into v_row from ops.postcode_distance_cache where postcode = upper(btrim(coalesce(p_postcode, '')));
  if not found then
    return null;
  end if;
  return jsonb_build_object(
    'miles', v_row.miles,
    'minutes', v_row.minutes,
    'method', v_row.method,
    'verified', v_row.verified,
    'speedMph', case when v_row.minutes is null or v_row.minutes = 0 then 42 else round((v_row.miles / (v_row.minutes / 60.0))::numeric, 1) end
  );
end;
$$;

revoke all on function public.install_distance_read(text) from public, anon, authenticated;
grant execute on function public.install_distance_read(text) to service_role;

create or replace function public.install_distance_write(
  p_postcode text,
  p_miles numeric,
  p_minutes numeric,
  p_method text,
  p_speed numeric
)
returns void
language plpgsql
security definer
set search_path = pg_catalog, ops
as $$
declare
  v_postcode text := upper(btrim(coalesce(p_postcode, '')));
begin
  if coalesce(auth.role(), '') is distinct from 'service_role' then
    raise exception 'app: You cannot store distances.';
  end if;
  if v_postcode = '' or p_miles is null or p_miles < 0 or p_method is null or btrim(p_method) = '' then
    raise exception 'app: That distance could not be stored.';
  end if;
  insert into ops.postcode_distance_cache (postcode, miles, minutes, method, verified)
  values (v_postcode, p_miles, p_minutes, btrim(p_method), true)
  on conflict (postcode) do update
  set miles = excluded.miles,
      minutes = excluded.minutes,
      method = excluded.method,
      verified = true,
      updated_at = now();
end;
$$;

revoke all on function public.install_distance_write(text, numeric, numeric, text, numeric) from public, anon, authenticated;
grant execute on function public.install_distance_write(text, numeric, numeric, text, numeric) to service_role;

create or replace function public.orbit_save_rate_card(p_card jsonb, p_reason text)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, ops, core, public
as $$
declare
  v_version integer;
begin
  if not core.is_ops_owner() then
    raise exception 'app: Only the owner can change pricing.';
  end if;
  if p_reason is null or char_length(btrim(p_reason)) not between 1 and 500 then
    raise exception 'app: Add a short reason for this pricing change.';
  end if;
  if p_card is null or jsonb_typeof(p_card) is distinct from 'object' then
    raise exception 'app: The rate card is not valid.';
  end if;
  if exists (
    select 1
    from jsonb_each(coalesce(p_card->'categories', '{}'::jsonb)) as item(key, value)
    where jsonb_typeof(value) is distinct from 'object'
      or coalesce((value->>'ground')::numeric, -1) < 0
      or coalesce((value->>'upper')::numeric, -1) < 0
  ) then
    raise exception 'app: Enter each rate as a number from zero.';
  end if;

  select coalesce(max(version), 0) + 1 into v_version from ops.pricing_settings;
  if v_version = 1 then
    raise exception 'app: Pricing settings are not configured.';
  end if;

  insert into ops.pricing_settings (
    version,
    markup_independent,
    markup_franchisee,
    markup_trade,
    markup_big_corporate,
    min_job_charge,
    margin_floor_pct,
    custom_deposit_fraction,
    large_order_threshold,
    variation_rounding_hours,
    sled_track_width_m,
    sled_base_minutes,
    sled_base_length_m,
    sled_extra_minutes_per_m,
    access_floor_uplift,
    access_step_uplift,
    access_long_carry_threshold_m,
    access_long_carry_uplift,
    install_hours_per_day,
    install_floor_hours,
    install_step_hours,
    install_long_carry_hours,
    local_max_miles,
    rate_card,
    changed_by,
    change_reason
  )
  select
    v_version,
    p.markup_independent,
    p.markup_franchisee,
    p.markup_trade,
    p.markup_big_corporate,
    p.min_job_charge,
    p.margin_floor_pct,
    p.custom_deposit_fraction,
    p.large_order_threshold,
    p.variation_rounding_hours,
    p.sled_track_width_m,
    p.sled_base_minutes,
    p.sled_base_length_m,
    p.sled_extra_minutes_per_m,
    p.access_floor_uplift,
    p.access_step_uplift,
    p.access_long_carry_threshold_m,
    p.access_long_carry_uplift,
    p.install_hours_per_day,
    p.install_floor_hours,
    p.install_step_hours,
    p.install_long_carry_hours,
    p.local_max_miles,
    p_card,
    auth.uid(),
    btrim(p_reason)
  from ops.pricing_settings p
  order by p.version desc
  limit 1;

  return public.orbit_read_settings();
end;
$$;

revoke all on function public.orbit_save_rate_card(jsonb, text) from public, anon;
grant execute on function public.orbit_save_rate_card(jsonb, text) to authenticated, service_role;

create or replace function public.orbit_read_settings()
returns jsonb
language plpgsql
stable
security definer
set search_path = core, ops, public
as $$
declare
  v_settings jsonb;
  v_pricing jsonb;
begin
  if not core.is_ops_owner() then
    raise exception 'app: Only the owner can read these settings.';
  end if;

  select coalesce(jsonb_agg(
    jsonb_build_object(
      'key', s.key,
      'module_id', s.module_id,
      'value', s.value,
      'version', s.version,
      'changed_by', s.changed_by,
      'change_reason', s.change_reason,
      'created_at', s.created_at
    )
    order by s.key
  ), '[]'::jsonb)
  into v_settings
  from core.settings_current s;

  select jsonb_build_object(
    'version', p.version,
    'markup_independent', p.markup_independent,
    'markup_franchisee', p.markup_franchisee,
    'markup_trade', p.markup_trade,
    'markup_big_corporate', p.markup_big_corporate,
    'min_job_charge', p.min_job_charge,
    'margin_floor_pct', p.margin_floor_pct,
    'custom_deposit_fraction', p.custom_deposit_fraction,
    'large_order_threshold', p.large_order_threshold,
    'variation_rounding_hours', p.variation_rounding_hours,
    'sled_track_width_m', p.sled_track_width_m,
    'sled_base_minutes', p.sled_base_minutes,
    'sled_base_length_m', p.sled_base_length_m,
    'sled_extra_minutes_per_m', p.sled_extra_minutes_per_m,
    'access_floor_uplift', p.access_floor_uplift,
    'access_step_uplift', p.access_step_uplift,
    'access_long_carry_threshold_m', p.access_long_carry_threshold_m,
    'access_long_carry_uplift', p.access_long_carry_uplift,
    'install_hours_per_day', p.install_hours_per_day,
    'install_floor_hours', p.install_floor_hours,
    'install_step_hours', p.install_step_hours,
    'install_long_carry_hours', p.install_long_carry_hours,
    'local_max_miles', p.local_max_miles,
    'rate_card', p.rate_card,
    'change_reason', p.change_reason,
    'created_at', p.created_at
  )
  into v_pricing
  from ops.pricing_settings p
  order by p.version desc
  limit 1;

  return jsonb_build_object(
    'settings', coalesce(v_settings, '[]'::jsonb),
    'pricing_settings', v_pricing
  );
end;
$$;

create or replace function public.orbit_pricing_snapshot()
returns jsonb
language plpgsql
stable
security definer
set search_path = ops, public
as $$
declare
  v_row ops.pricing_settings%rowtype;
begin
  if coalesce(auth.role(), '') is distinct from 'service_role' then
    raise exception 'app: You cannot read pricing settings.';
  end if;
  select * into v_row from ops.pricing_settings order by version desc limit 1;
  if not found then
    return null;
  end if;
  return jsonb_build_object(
    'version', v_row.version,
    'markup_independent', v_row.markup_independent,
    'markup_franchisee', v_row.markup_franchisee,
    'markup_trade', v_row.markup_trade,
    'markup_big_corporate', v_row.markup_big_corporate,
    'min_job_charge', v_row.min_job_charge,
    'margin_floor_pct', v_row.margin_floor_pct,
    'large_order_threshold', v_row.large_order_threshold,
    'variation_rounding_hours', v_row.variation_rounding_hours,
    'sled_track_width_m', v_row.sled_track_width_m,
    'sled_base_minutes', v_row.sled_base_minutes,
    'sled_base_length_m', v_row.sled_base_length_m,
    'sled_extra_minutes_per_m', v_row.sled_extra_minutes_per_m,
    'access_floor_uplift', v_row.access_floor_uplift,
    'access_step_uplift', v_row.access_step_uplift,
    'access_long_carry_threshold_m', v_row.access_long_carry_threshold_m,
    'access_long_carry_uplift', v_row.access_long_carry_uplift,
    'install_hours_per_day', v_row.install_hours_per_day,
    'install_floor_hours', v_row.install_floor_hours,
    'install_step_hours', v_row.install_step_hours,
    'install_long_carry_hours', v_row.install_long_carry_hours,
    'local_max_miles', v_row.local_max_miles,
    'rate_card', v_row.rate_card
  );
end;
$$;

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
        'status', case
          when i.id is null and q.payload->>'quoteMode' = 'subcontractor' then 'awaiting_subcontractor'
          else ops.sales_quote_status(i.status, q.expires_at)
        end,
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

revoke all on function public.sales_quote_board() from public, anon;
grant execute on function public.sales_quote_board() to authenticated, service_role;

create or replace function public.sales_quote_read(p_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = pg_catalog, ops, public
as $$
declare
  v_quote ops.install_quotes%rowtype;
  v_install ops.installs%rowtype;
  v_service jsonb;
  v_assignee uuid;
  v_name text;
  v_status text;
  v_can_delete boolean;
begin
  perform ops.sales_quote_can_read();
  v_can_delete := public.workspace_can('sales', 'edit');
  select * into v_quote from ops.install_quotes where id = p_id;
  if v_quote.id is not null then
    select * into v_install
    from ops.installs
    where id = coalesce(
      v_quote.install_id,
      (select latest.id from ops.installs latest where latest.quote_id = v_quote.id order by latest.created_at desc limit 1)
    );
    v_status := case
      when v_install.id is null and v_quote.payload->>'quoteMode' = 'subcontractor' then 'awaiting_subcontractor'
      else ops.sales_quote_status(v_install.status, v_quote.expires_at)
    end;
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
      'postcode', nullif(btrim(coalesce(v_quote.payload->>'postcode', '')), ''),
      'quoteMode', case when v_quote.payload->>'quoteMode' = 'subcontractor' then 'subcontractor' else 'in_house' end,
      'lines', coalesce(v_quote.payload->'lines', '[]'::jsonb),
      'rateCard', v_quote.payload->'rateCard',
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
        and coalesce(v_quote.payload->>'quoteMode', '') <> 'subcontractor'
        and (v_install.id is null or v_install.status in ('cancelled', 'completed')),
      'canDelete', v_can_delete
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
    'postcode', null,
    'quoteMode', 'in_house',
    'lines', '[]'::jsonb,
    'rateCard', null,
    'canBook', false,
    'canDelete', v_can_delete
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

create or replace function public.subcontractor_open(p_quote_id uuid, p_dates date[], p_sends jsonb)
returns jsonb language plpgsql security definer set search_path = ops, public as $$
declare
  v_quote ops.install_quotes%rowtype;
  v_install ops.installs%rowtype;
  v_payload jsonb;
  v_requirements jsonb;
  v_id uuid;
  v_existing ops.subcontractor_threads%rowtype;
  v_send jsonb;
  v_sub uuid;
  v_token text;
  v_emails text[] := '{}';
  v_pending jsonb;
  v_threads jsonb := '[]'::jsonb;
  v_block text;
begin
  if ops.is_field_engineer() then
    raise exception 'app: Field engineers cannot do that.';
  end if;
  if not (public.workspace_can('sales', 'edit') or public.workspace_can('operations', 'edit')) then
    raise exception 'app: You cannot send a subcontractor quote.';
  end if;
  -- The timeframe is written in the email. A date list is optional.
  if exists (select 1 from unnest(p_dates) as day where extract(isodow from day) >= 6) then
    raise exception 'app: Suggested dates have to be weekdays.';
  end if;
  select * into v_quote from ops.install_quotes where id = p_quote_id for update;
  if v_quote.id is null then raise exception 'app: Price the order before asking subcontractors.'; end if;
  if v_quote.created_by is distinct from auth.uid() and not public.workspace_is_admin() and not public.workspace_can('operations', 'edit') then
    raise exception 'app: You cannot send that quote.';
  end if;
  select other.status into v_block
  from ops.installs other
  where other.id is distinct from v_quote.install_id
    and other.status in ('quoting', 'booked')
    and ops.install_order_key(other.order_number) is not null
    and ops.install_order_key(other.order_number) = ops.install_order_key(v_quote.order_number)
  order by case when other.status = 'quoting' then 0 else 1 end
  limit 1;
  if v_block = 'quoting' then
    raise exception 'app: That order is out for a subcontractor quote.';
  end if;
  if v_block = 'booked' then
    raise exception 'app: That order is already booked.';
  end if;
  v_payload := v_quote.payload;
  v_requirements := coalesce(v_payload->'requirements', '{}'::jsonb);
  if v_quote.install_id is not null then
    select * into v_install from ops.installs where id = v_quote.install_id for update;
    if v_install.status is distinct from 'quoting' then raise exception 'app: That order is already booked.'; end if;
    update ops.installs set suggested_dates = p_dates, updated_at = now() where id = v_install.id;
  else
    insert into ops.installs (
      quote_id, order_number, goods_net, install_price, start_on, end_on,
      customer_name, contact_name, contact_email, contact_phone, site_address,
      status, booking_rep_id, service_quote_id, proposal_path,
      flags, hq_build, site_install, crew, van_size, van_count, lines,
      cin7_sale_id, cin7_customer_id, delivered_by, suggested_dates
    ) values (
      v_quote.id, v_quote.order_number, (v_payload->>'goodsNet')::numeric, null, null, null,
      coalesce(v_payload->>'customerName', ''), v_payload->>'contactName', v_payload->>'contactEmail',
      v_payload->>'contactPhone', v_payload->>'siteAddress', 'quoting', auth.uid(),
      nullif(v_payload->>'serviceQuoteId', '')::uuid, v_payload->>'proposalPath',
      coalesce(v_payload->'flags', '[]'::jsonb), coalesce(v_payload->'hqBuild', '{}'::jsonb),
      coalesce(v_payload->'siteInstall', '{}'::jsonb),
      greatest(coalesce((v_requirements->>'installers')::integer, 1), 1),
      case when coalesce(v_requirements->>'vanSize', 'small') = 'crafter' then 'crafter' else 'small' end,
      greatest(coalesce((v_requirements->>'vanCount')::integer, 1), 1),
      coalesce(v_payload->'lines', '[]'::jsonb), v_payload->>'cin7SaleId', v_payload->>'cin7CustomerId',
      'subcontractor', p_dates
    ) returning * into v_install;
    update ops.install_quotes set install_id = v_install.id where id = v_quote.id;
  end if;

  for v_send in select value from jsonb_array_elements(coalesce(p_sends, '[]'::jsonb))
  loop
    v_sub := (v_send->>'subcontractorId')::uuid;
    v_token := v_send->>'replyToken';
    if v_token is null or v_token !~ '^[a-z0-9]{16,64}$' then
      raise exception 'app: The reply address could not be made.';
    end if;
    if not exists (select 1 from ops.subcontractors where id = v_sub and status <> 'inactive') then
      raise exception 'app: That subcontractor cannot be emailed.';
    end if;
    select coalesce(array_agg(distinct lower(btrim(item))), '{}') into v_emails
    from jsonb_array_elements_text(case when jsonb_typeof(v_send->'to') = 'array' then v_send->'to' else jsonb_build_array(v_send->>'to') end) as listed(item)
    where btrim(item) <> '';
    if coalesce(array_length(v_emails, 1), 0) = 0 or exists (select 1 from unnest(v_emails) as addr where ops.subcontractor_email_blocked(addr)) then
      raise exception 'app: Check email before sending.';
    end if;
    select * into v_existing from ops.subcontractor_threads where install_id = v_install.id and subcontractor_id = v_sub;
    if v_existing.id is not null and v_existing.status is distinct from 'failed' then
      raise exception 'app: That subcontractor was already emailed for this order.';
    end if;
    if v_existing.id is null then
      insert into ops.subcontractor_threads (install_id, subcontractor_id, reply_token, subject, status)
      values (v_install.id, v_sub, v_token, coalesce(v_send->>'subject', 'Install quote'), 'queued')
      returning id into v_id;
    else
      update ops.subcontractor_threads
      set status = 'queued', subject = coalesce(v_send->>'subject', subject)
      where id = v_existing.id
      returning id, reply_token into v_id, v_token;
    end if;
    select coalesce(jsonb_agg(addr), '[]'::jsonb) into v_pending
    from unnest(v_emails) as addr
    where not exists (
      select 1 from ops.subcontractor_messages message
      where message.thread_id = v_id and message.direction = 'out' and lower(message.to_address) = addr
        and message.delivery in ('logged', 'sent', 'redirected')
    );
    v_threads := v_threads || jsonb_build_array(jsonb_build_object(
      'id', v_id, 'subcontractorId', v_sub, 'replyToken', v_token, 'emails', v_pending
    ));
  end loop;
  if jsonb_array_length(v_threads) = 0 then raise exception 'app: Choose a subcontractor.'; end if;
  return jsonb_build_object('installId', v_install.id, 'threads', v_threads);
end;
$$;


notify pgrst, 'reload schema';
