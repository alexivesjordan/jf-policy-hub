-- Lift answer, install length settings, and booking-date rules.
-- Placeholder hours and the local mileage are settings, not new money rates.
-- Rollback: supabase/rollbacks/20261214172214_install_lift_length_dates_down.sql
-- The rollback drops the new settings columns. Quote rows stay.
-- It does not delete install bookings.

alter table ops.pricing_settings
  add column if not exists install_hours_per_day numeric(8,2) not null default 8,
  add column if not exists install_floor_hours numeric(8,2) not null default 0.5,
  add column if not exists install_step_hours numeric(8,2) not null default 0.05,
  add column if not exists install_long_carry_hours numeric(8,2) not null default 1,
  add column if not exists local_max_miles numeric(8,2) not null default 30;

comment on column ops.pricing_settings.install_hours_per_day is
  'PLACEHOLDER 8. Hours in one on-site install day. Alex tunes this.';
comment on column ops.pricing_settings.install_floor_hours is
  'PLACEHOLDER 0.5. Extra wall-clock hours per floor when the lift is not suitable.';
comment on column ops.pricing_settings.install_step_hours is
  'PLACEHOLDER 0.05. Extra wall-clock hours per step.';
comment on column ops.pricing_settings.install_long_carry_hours is
  'PLACEHOLDER 1. Extra wall-clock hours for a long carry.';
comment on column ops.pricing_settings.local_max_miles is
  'PLACEHOLDER 30. One-way miles from the depot. A site at or under this is local and may span a weekend.';

alter table ops.pricing_settings
  drop constraint if exists pricing_settings_install_hours_per_day_check,
  drop constraint if exists pricing_settings_install_floor_hours_check,
  drop constraint if exists pricing_settings_install_step_hours_check,
  drop constraint if exists pricing_settings_install_long_carry_hours_check,
  drop constraint if exists pricing_settings_local_max_miles_check;

alter table ops.pricing_settings
  add constraint pricing_settings_install_hours_per_day_check check (install_hours_per_day > 0 and install_hours_per_day <= 24),
  add constraint pricing_settings_install_floor_hours_check check (install_floor_hours >= 0),
  add constraint pricing_settings_install_step_hours_check check (install_step_hours >= 0),
  add constraint pricing_settings_install_long_carry_hours_check check (install_long_carry_hours >= 0),
  add constraint pricing_settings_local_max_miles_check check (local_max_miles >= 0);

create or replace function ops.access_answers_ready(p_access jsonb)
returns boolean
language sql
immutable
as $$
  select coalesce(
    jsonb_typeof(p_access) = 'object'
    and p_access->>'groundFloor' in ('yes', 'no')
    and p_access->>'parking' in ('yes', 'no')
    and p_access->>'accessPoint' in ('single_door', 'double_door', 'fire_exit')
    and p_access->>'otherMode' in ('none', 'text')
    and (
      p_access->>'groundFloor' = 'yes'
      or (
        coalesce(p_access->>'floorLevel', '') ~ '^[1-9][0-9]{0,2}$'
        and coalesce(p_access->>'steps', '') ~ '^[0-9]{1,3}$'
        and p_access->>'equipmentLift' in ('yes', 'no')
      )
    )
    and (
      p_access->>'parking' = 'no'
      or (
        char_length(btrim(coalesce(p_access->>'distance', ''))) between 1 and 120
        and p_access->>'paid' in ('yes', 'no')
      )
    )
    and (
      p_access->>'otherMode' = 'none'
      or char_length(btrim(coalesce(p_access->>'otherText', ''))) between 1 and 500
    ),
    false
  );
$$;


create or replace function ops.install_quote_is_local(p_payload jsonb)
returns boolean
language sql
stable
set search_path = ops, public
as $$
  select coalesce(
    nullif(p_payload->>'oneWayMiles', '')::numeric
      <= (select s.local_max_miles from ops.pricing_settings s order by s.version desc limit 1),
    false
  );
$$;

revoke all on function ops.install_quote_is_local(jsonb) from public, anon, authenticated;

create or replace function ops.install_start_block(p_start date, p_days integer, p_local boolean)
returns text
language plpgsql
immutable
as $$
declare
  v_day date := p_start;
  v_left integer := greatest(coalesce(p_days, 1), 1);
  v_guard integer := 0;
  v_year integer;
  v_week integer;
begin
  if p_start is null or extract(isodow from p_start) >= 6 then
    return 'Weekend';
  end if;
  v_year := extract(isoyear from p_start);
  v_week := extract(week from p_start);
  while v_left > 0 and v_guard < 400 loop
    if extract(isodow from v_day) < 6 then
      if not coalesce(p_local, false)
         and (
           extract(isoyear from v_day) is distinct from v_year
           or extract(week from v_day) is distinct from v_week
         ) then
        return 'Spans a weekend';
      end if;
      v_left := v_left - 1;
    end if;
    if v_left > 0 then
      v_day := v_day + 1;
    end if;
    v_guard := v_guard + 1;
  end loop;
  if v_left > 0 then
    return 'Spans a weekend';
  end if;
  return null;
end;
$$;

revoke all on function ops.install_start_block(date, integer, boolean) from public, anon, authenticated;

-- Drop the previous signature so the longer one is the only save function.

drop function if exists public.orbit_save_pricing(numeric, numeric, numeric, numeric, numeric, numeric, numeric, numeric, numeric, text, numeric, numeric, numeric, numeric, numeric, numeric, numeric, numeric);

create or replace function public.orbit_save_pricing(
  p_markup_independent numeric,
  p_markup_franchisee numeric,
  p_markup_trade numeric,
  p_markup_big_corporate numeric,
  p_min_job_charge numeric,
  p_margin_floor_pct numeric,
  p_custom_deposit_fraction numeric,
  p_large_order_threshold numeric,
  p_variation_rounding_hours numeric,
  p_change_reason text,
  p_sled_track_width_m numeric default null,
  p_sled_base_minutes numeric default 180,
  p_sled_base_length_m numeric default 10,
  p_sled_extra_minutes_per_m numeric default 6,
  p_access_floor_uplift numeric default 40,
  p_access_step_uplift numeric default 8,
  p_access_long_carry_threshold_m numeric default 25,
  p_access_long_carry_uplift numeric default 75,
  p_install_hours_per_day numeric default 8,
  p_install_floor_hours numeric default 0.5,
  p_install_step_hours numeric default 0.05,
  p_install_long_carry_hours numeric default 1,
  p_local_max_miles numeric default 30
)
returns jsonb
language plpgsql
security definer
set search_path = ops, core, public
as $$
declare
  v_version integer;
begin
  if not core.is_ops_owner() then
    raise exception 'app: Only the owner can change pricing.';
  end if;

  if p_change_reason is null or char_length(trim(p_change_reason)) not between 1 and 500 then
    raise exception 'app: Add a short reason for this pricing change.';
  end if;

  if p_markup_independent is null or p_markup_independent < 0 or p_markup_independent > 5
     or p_markup_franchisee is null or p_markup_franchisee < 0 or p_markup_franchisee > 5
     or p_markup_trade is null or p_markup_trade < 0 or p_markup_trade > 5
     or p_markup_big_corporate is null or p_markup_big_corporate < 0 or p_markup_big_corporate > 5
  then
    raise exception 'app: Enter each markup as a percentage from 0 to 500.';
  end if;

  if p_min_job_charge is not null and p_min_job_charge < 0 then
    raise exception 'app: The minimum job charge cannot be negative.';
  end if;

  if p_margin_floor_pct is not null and (p_margin_floor_pct < 0 or p_margin_floor_pct > 5) then
    raise exception 'app: Enter the margin floor as a percentage from 0 to 500.';
  end if;

  if p_custom_deposit_fraction is null or p_custom_deposit_fraction < 0 or p_custom_deposit_fraction > 1 then
    raise exception 'app: The custom deposit fraction must be between 0 and 1.';
  end if;

  if p_large_order_threshold is null or p_large_order_threshold < 0 then
    raise exception 'app: The large-order threshold cannot be negative.';
  end if;

  if p_variation_rounding_hours is null or p_variation_rounding_hours <= 0 or p_variation_rounding_hours > 24 then
    raise exception 'app: The variation rounding must be between 0 and 24 hours.';
  end if;

  if p_sled_track_width_m is not null and p_sled_track_width_m <= 0 then
    raise exception 'app: Sled track width must be above zero.';
  end if;

  if p_sled_base_minutes is null or p_sled_base_minutes <= 0 then
    raise exception 'app: Sled track base minutes must be above zero.';
  end if;

  if p_sled_base_length_m is null or p_sled_base_length_m <= 0 then
    raise exception 'app: Sled track base length must be above zero.';
  end if;

  if p_sled_extra_minutes_per_m is null or p_sled_extra_minutes_per_m < 0 then
    raise exception 'app: Extra minutes per metre cannot be negative.';
  end if;

  if p_access_floor_uplift is null or p_access_floor_uplift < 0 then
    raise exception 'app: The floor uplift cannot be negative.';
  end if;

  if p_access_step_uplift is null or p_access_step_uplift < 0 then
    raise exception 'app: The step uplift cannot be negative.';
  end if;

  if p_access_long_carry_threshold_m is null or p_access_long_carry_threshold_m <= 0 then
    raise exception 'app: The long-carry threshold must be above zero.';
  end if;

  if p_access_long_carry_uplift is null or p_access_long_carry_uplift < 0 then
    raise exception 'app: The long-carry uplift cannot be negative.';
  end if;

  if p_install_hours_per_day is null or p_install_hours_per_day <= 0 or p_install_hours_per_day > 24 then
    raise exception 'app: Install hours per day must be between 0 and 24.';
  end if;

  if p_install_floor_hours is null or p_install_floor_hours < 0
     or p_install_step_hours is null or p_install_step_hours < 0
     or p_install_long_carry_hours is null or p_install_long_carry_hours < 0 then
    raise exception 'app: Access hours cannot be negative.';
  end if;

  if p_local_max_miles is null or p_local_max_miles < 0 then
    raise exception 'app: Local mileage cannot be negative.';
  end if;

  select coalesce(max(version), 0) + 1 into v_version from ops.pricing_settings;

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
    changed_by,
    change_reason
  ) values (
    v_version,
    p_markup_independent,
    p_markup_franchisee,
    p_markup_trade,
    p_markup_big_corporate,
    p_min_job_charge,
    p_margin_floor_pct,
    p_custom_deposit_fraction,
    p_large_order_threshold,
    p_variation_rounding_hours,
    p_sled_track_width_m,
    p_sled_base_minutes,
    p_sled_base_length_m,
    p_sled_extra_minutes_per_m,
    p_access_floor_uplift,
    p_access_step_uplift,
    p_access_long_carry_threshold_m,
    p_access_long_carry_uplift,
    p_install_hours_per_day,
    p_install_floor_hours,
    p_install_step_hours,
    p_install_long_carry_hours,
    p_local_max_miles,
    auth.uid(),
    trim(p_change_reason)
  );

  return public.orbit_read_settings();
end;
$$;

revoke all on function public.orbit_save_pricing(numeric, numeric, numeric, numeric, numeric, numeric, numeric, numeric, numeric, text, numeric, numeric, numeric, numeric, numeric, numeric, numeric, numeric, numeric, numeric, numeric, numeric, numeric) from public, anon;

grant execute on function public.orbit_save_pricing(numeric, numeric, numeric, numeric, numeric, numeric, numeric, numeric, numeric, text, numeric, numeric, numeric, numeric, numeric, numeric, numeric, numeric, numeric, numeric, numeric, numeric, numeric) to authenticated, service_role;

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
    'local_max_miles', v_row.local_max_miles
  );
end;
$$;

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

  if v_rebook and v_existing.start_on = p_start and v_existing.warranty_option is not distinct from v_option then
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
  if ops.install_start_block(p_start, v_total, ops.install_quote_is_local(v_payload)) is not null then
    raise exception 'app: That start date is not available.';
  end if;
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

create or replace function public.install_move(p_id uuid, p_start date)
returns jsonb
language plpgsql
security definer
set search_path = ops, core, public
as $$
declare
  v_row ops.installs%rowtype;
  v_quote ops.install_quotes%rowtype;
  v_total integer;
  v_days date[];
  v_ids uuid[];
  v_end date;
  v_weekends boolean := false;
  v_requirements jsonb;
  v_resources jsonb;
begin
  perform public.install_claim_engineer();
  if ops.is_field_engineer() and not public.workspace_is_admin() then
    raise exception 'app: You cannot move that install.';
  end if;
  if not public.workspace_can('operations', 'edit') then
    raise exception 'app: You cannot move that install.';
  end if;
  select * into v_row from ops.installs where id = p_id for update;
  if v_row.id is null or v_row.status = 'cancelled' then
    raise exception 'app: That install was not found.';
  end if;
  if v_row.status = 'quoting' then
    raise exception 'app: Award the subcontractor quote before moving dates.';
  end if;
  select * into v_quote from ops.install_quotes where id = v_row.quote_id;
  v_total := greatest(coalesce((v_quote.payload->>'totalDays')::integer, 1), 1);
  if ops.install_start_block(p_start, v_total, ops.install_quote_is_local(v_quote.payload)) is not null then
    raise exception 'app: That start date is not available.';
  end if;
  select coalesce(array_agg(day order by day), '{}') into v_days from ops.install_working_days(p_start, v_total, v_weekends) as day;
  if coalesce(array_length(v_days, 1), 0) < v_total or v_days[1] is distinct from p_start then
    raise exception 'app: Choose a weekday start date.';
  end if;
  delete from ops.install_reservations where install_id = v_row.id;
  v_requirements := coalesce(v_quote.payload->'requirements', '{}'::jsonb);
  v_ids := ops.pick_install_resources(
    v_days, v_row.crew,
    greatest(coalesce((v_requirements->>'licensedDrivers')::integer, 0), 0),
    v_row.van_size, v_row.van_count,
    coalesce((v_requirements->>'stairClimber')::boolean, false)
  );
  if v_ids is null then
    raise exception 'app: Those engineers or vans are no longer free. Choose another start date.';
  end if;
  v_end := v_days[array_length(v_days, 1)];
  v_resources := ops.hold_install_resources(v_row.id, v_ids, v_days);
  update ops.installs set start_on = p_start, end_on = v_end, resources = v_resources, updated_at = now() where id = v_row.id;
  update core.token_links
  set expires_at = (v_end::timestamp + time '23:59:59') at time zone 'UTC'
  where purpose = 'access_form'
    and entity_schema = 'ops'
    and entity_table = 'installs'
    and entity_id = v_row.id
    and revoked_at is null;
  perform ops.sync_install_prep(v_row.id);
  return public.install_read(v_row.id);
end;
$$;

create or replace function public.install_available_starts(p_quote_id uuid, p_from date, p_to date)
returns jsonb
language plpgsql
stable
security definer
set search_path = ops, public
as $$
declare
  v_quote ops.install_quotes%rowtype;
  v_payload jsonb;
  v_total integer;
  v_weekends boolean := false;
  v_day date;
  v_days date[];
  v_found date[] := '{}';
  v_requirements jsonb;
begin
  if ops.is_field_engineer() then
    raise exception 'app: You cannot see install dates.';
  end if;
  if not (public.workspace_can('sales', 'view') or public.workspace_can('operations', 'view')) then
    raise exception 'app: You cannot see install dates.';
  end if;
  select * into v_quote from ops.install_quotes where id = p_quote_id;
  if v_quote.id is null then
    raise exception 'app: Price the order before booking.';
  end if;
  if v_quote.created_by is distinct from auth.uid() and not public.workspace_is_admin() and not public.workspace_can('operations', 'view') then
    raise exception 'app: You cannot see dates for that quote.';
  end if;
  if p_from is null or p_to is null or p_to < p_from or p_to > p_from + 120 then
    raise exception 'app: Choose a shorter date range.';
  end if;
  v_payload := v_quote.payload;
  v_total := greatest(coalesce((v_payload->>'totalDays')::integer, 1), 1);
  v_requirements := coalesce(v_payload->'requirements', '{}'::jsonb);
  v_day := p_from;
  while v_day <= p_to loop
    if v_weekends or extract(isodow from v_day) < 6 then
      select coalesce(array_agg(day order by day), '{}') into v_days
      from ops.install_working_days(v_day, v_total, v_weekends) as day;
      if ops.install_start_block(v_day, v_total, ops.install_quote_is_local(v_payload)) is null and v_days[1] is not distinct from v_day and ops.pick_install_resources(
        v_days,
        greatest(coalesce((v_requirements->>'installers')::integer, 1), 1),
        greatest(coalesce((v_requirements->>'licensedDrivers')::integer, 0), 0),
        coalesce(v_requirements->>'vanSize', 'small'),
        greatest(coalesce((v_requirements->>'vanCount')::integer, 1), 1),
        coalesce((v_requirements->>'stairClimber')::boolean, false)
      ) is not null then
        v_found := v_found || v_day;
      end if;
    end if;
    v_day := v_day + 1;
  end loop;
  return to_jsonb(v_found);
end;
$$;

