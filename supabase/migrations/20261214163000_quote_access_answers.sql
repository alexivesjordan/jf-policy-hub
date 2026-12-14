-- Site access answers on the install quote, and placeholder access uplifts.
-- Answers sit on the quote row, so they follow that row's visibility.
-- Uplifts are placeholder rates for Alex to tune. They are not applied in SQL.
-- Rollback: supabase/rollbacks/20261214163000_quote_access_answers_down.sql
-- The rollback drops these columns. It does not delete quote rows.

alter table ops.install_quotes
  add column if not exists access_answers jsonb;

comment on column ops.install_quotes.access_answers is
  'Site access answers saved with this quote. Same row and the same visibility as the quote.';

alter table ops.pricing_settings
  add column if not exists access_floor_uplift numeric(12,2) not null default 40,
  add column if not exists access_step_uplift numeric(12,2) not null default 8,
  add column if not exists access_long_carry_threshold_m numeric(8,2) not null default 25,
  add column if not exists access_long_carry_uplift numeric(12,2) not null default 75;

comment on column ops.pricing_settings.access_floor_uplift is
  'PLACEHOLDER £40 per floor above ground. Alex tunes this. Internal cost, before markup.';

comment on column ops.pricing_settings.access_step_uplift is
  'PLACEHOLDER £8 per step. Alex tunes this. Internal cost, before markup.';

comment on column ops.pricing_settings.access_long_carry_threshold_m is
  'PLACEHOLDER 25 metres. A longer on-site carry, or no on-site parking, is a long carry.';

comment on column ops.pricing_settings.access_long_carry_uplift is
  'PLACEHOLDER £75 flat long-carry cost. Alex tunes this. Internal cost, before markup.';

alter table ops.pricing_settings
  drop constraint if exists pricing_settings_access_floor_uplift_check,
  drop constraint if exists pricing_settings_access_step_uplift_check,
  drop constraint if exists pricing_settings_access_long_carry_threshold_m_check,
  drop constraint if exists pricing_settings_access_long_carry_uplift_check;

alter table ops.pricing_settings
  add constraint pricing_settings_access_floor_uplift_check check (access_floor_uplift >= 0),
  add constraint pricing_settings_access_step_uplift_check check (access_step_uplift >= 0),
  add constraint pricing_settings_access_long_carry_threshold_m_check check (access_long_carry_threshold_m > 0),
  add constraint pricing_settings_access_long_carry_uplift_check check (access_long_carry_uplift >= 0);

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

revoke all on function ops.access_answers_ready(jsonb) from public, anon, authenticated;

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

-- Same callers as install_recent_quotes: the quote's creator or owner.
create or replace function public.install_quote_access(p_order_number text)
returns jsonb
language plpgsql
stable
security definer
set search_path = ops, public
as $$
declare
  v_key text;
  v_row jsonb;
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
  v_key := ops.install_order_key(p_order_number);
  if v_key is null then
    return null;
  end if;

  select jsonb_build_object(
    'answers', q.access_answers,
    'customerName', coalesce(q.payload->>'customerName', ''),
    'installStart', (
      select to_char(i.start_on, 'YYYY-MM-DD')
      from ops.installs i
      where i.quote_id = q.id
        and i.status <> 'cancelled'
      order by i.created_at desc
      limit 1
    )
  )
  into v_row
  from ops.install_quotes q
  where (q.created_by = auth.uid() or q.owner_user_id = auth.uid())
    and ops.install_order_key(q.order_number) = v_key
    and q.access_answers is not null
  order by q.updated_at desc nulls last, q.created_at desc
  limit 1;

  return v_row;
end;
$$;

comment on function public.install_quote_access(text) is
  'Latest access answers for an order the caller created or owns. Same visibility as their install quotes.';

revoke all on function public.install_quote_access(text) from public, anon;
grant execute on function public.install_quote_access(text) to authenticated, service_role;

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
    'access_long_carry_uplift', v_row.access_long_carry_uplift
  );
end;
$$;

drop function if exists public.orbit_save_pricing(numeric, numeric, numeric, numeric, numeric, numeric, numeric, numeric, numeric, text, numeric, numeric, numeric, numeric);

create function public.orbit_save_pricing(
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
  p_access_long_carry_uplift numeric default 75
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
    auth.uid(),
    trim(p_change_reason)
  );

  return public.orbit_read_settings();
end;
$$;

revoke all on function public.orbit_save_pricing(numeric, numeric, numeric, numeric, numeric, numeric, numeric, numeric, numeric, text, numeric, numeric, numeric, numeric, numeric, numeric, numeric, numeric) from public, anon;
grant execute on function public.orbit_save_pricing(numeric, numeric, numeric, numeric, numeric, numeric, numeric, numeric, numeric, text, numeric, numeric, numeric, numeric, numeric, numeric, numeric, numeric) to authenticated, service_role;
