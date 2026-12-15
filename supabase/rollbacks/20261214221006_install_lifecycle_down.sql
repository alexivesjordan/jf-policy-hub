-- Rolls back 20261214221006_install_lifecycle.
-- Refuses when a resource is on two installs the same day, or a row is Requested, QC, or awaiting feedback.
-- Booked (Access form sent) and Booked (Access form completed) both return to booked.
-- The old booked versus scheduled split is not recoverable.

do $$
begin
  if exists (
    select 1 from ops.install_reservations
    group by resource_id, day
    having count(*) > 1
  ) then
    raise exception 'ROLLBACK BLOCKED: a resource is booked on two installs the same day.';
  end if;
  if exists (
    select 1 from ops.installs
    where status in ('requested', 'qc', 'awaiting_feedback')
  ) then
    raise exception 'ROLLBACK BLOCKED: an install is requested, in QC, or awaiting feedback.';
  end if;
end
$$;

drop trigger if exists installs_access_advances_status on ops.installs;
drop trigger if exists installs_rewrite_legacy_status on ops.installs;

update ops.installs set status = 'booked' where status in ('form_sent', 'form_done');

alter table ops.installs drop constraint installs_status_check;
alter table ops.installs add constraint installs_status_check check (
  status in ('quoting', 'booked', 'scheduled', 'in_progress', 'completed', 'cancelled')
);

alter table ops.install_reservations drop constraint install_reservations_pkey;
drop index if exists ops.install_reservations_install_resource_day_uidx;
drop index if exists ops.install_reservations_resource_day_idx;
alter table ops.install_reservations drop column id;
alter table ops.install_reservations add constraint install_reservations_pkey primary key (resource_id, day);

create or replace function ops.hold_install_resources(p_install uuid, p_ids uuid[], p_days date[])
returns jsonb
language plpgsql
as $$
declare
  v_id uuid;
  v_day date;
  v_resources jsonb := '[]'::jsonb;
begin
  perform 1
  from ops.resources
  where id = any(p_ids)
  order by id
  for update;

  foreach v_id in array p_ids loop
    foreach v_day in array p_days loop
      insert into ops.install_reservations (install_id, resource_id, day)
      values (p_install, v_id, v_day);
    end loop;
  end loop;

  select coalesce(jsonb_agg(jsonb_build_object(
    'id', r.id,
    'name', r.name,
    'resourceType', r.resource_type
  ) order by r.resource_type, r.name), '[]'::jsonb)
  into v_resources
  from ops.resources r
  where r.id = any(p_ids);
  return v_resources;
exception
  when unique_violation then
    raise exception 'app: Those engineers or vans are no longer free. Choose another start date.';
end;
$$;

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

create or replace function public.install_set_status(p_id uuid, p_status text)
returns jsonb
language plpgsql
security definer
set search_path = ops, core, public
as $$
declare
  v_status text;
begin
  perform public.install_claim_engineer();
  if ops.is_field_engineer() and not public.workspace_is_admin() then
    raise exception 'app: You cannot change that install.';
  end if;
  if not public.workspace_can('operations', 'edit') then
    raise exception 'app: You cannot change that install.';
  end if;
  if p_status not in ('booked', 'scheduled', 'in_progress', 'completed', 'cancelled') then
    raise exception 'app: Choose a status.';
  end if;
  select status into v_status from ops.installs where id = p_id for update;
  if v_status is null then
    raise exception 'app: That install was not found.';
  end if;
  if v_status = 'quoting' and p_status <> 'cancelled' then
    raise exception 'app: Award the subcontractor quote before changing the status.';
  end if;
  if p_status = 'cancelled' then
    perform ops.finish_install_cancel(p_id, 'Cancelled from the operations status control.');
    return public.install_read(p_id);
  end if;
  update ops.installs set status = p_status, updated_at = now() where id = p_id;
  return public.install_read(p_id);
end;
$$;

create or replace function ops.finish_install_cancel(p_id uuid, p_reason text)
returns void
language plpgsql
security definer
set search_path = ops, core, public
as $$
declare
  v_status text;
begin
  select status into v_status from ops.installs where id = p_id for update;
  if v_status is null then
    raise exception 'app: That install was not found.';
  end if;
  if v_status is distinct from 'cancelled' then
    if v_status = 'quoting' then
      update ops.install_quotes set install_id = null where install_id = p_id;
    end if;
    update ops.installs
    set status = 'cancelled', updated_at = now()
    where id = p_id;
    insert into core.audit_log (
      actor_id, module_id, entity_schema, entity_table, entity_id,
      action, field_name, old_value, new_value, details
    ) values (
      auth.uid(), 'operations', 'ops', 'installs', p_id,
      'cancel', 'status', to_jsonb(v_status), to_jsonb('cancelled'::text),
      jsonb_build_object('reason', p_reason)
    );
  end if;
  delete from ops.install_reservations where install_id = p_id;
  update core.token_links
  set revoked_at = coalesce(revoked_at, now())
  where entity_schema = 'ops'
    and entity_table = 'installs'
    and entity_id = p_id
    and purpose in ('access_form', 'subcontractor_job')
    and revoked_at is null;
  perform ops.cancel_install_prep(p_id);
end;
$$;

create or replace function public.install_start_job(p_install uuid)
returns jsonb
language plpgsql
security definer
set search_path = ops, public
as $$
declare
  v_row ops.installs%rowtype;
  v_today date := (timezone('Europe/London', now()))::date;
  v_started timestamptz;
  v_status text;
begin
  if auth.uid() is null then
    raise exception 'app: You need to be signed in.';
  end if;
  if not ops.visit_can(p_install) then
    raise exception 'app: You cannot start that job.';
  end if;
  select * into v_row from ops.installs where id = p_install for update;
  if v_row.id is null or v_row.status = 'cancelled' then
    raise exception 'app: That job was not found.';
  end if;
  if v_row.started_at is not null then
    return jsonb_build_object('startedAt', v_row.started_at, 'status', v_row.status);
  end if;
  if not ops.install_day_open(v_row.start_on, v_row.end_on, v_today) then
    raise exception 'app: Start this job on an install day.';
  end if;
  update ops.installs
  set started_at = now(),
      status = case when status in ('booked', 'scheduled') then 'in_progress' else status end,
      updated_at = now()
  where id = p_install
  returning started_at, status into v_started, v_status;
  return jsonb_build_object('startedAt', v_started, 'status', v_status);
end;
$$;

create or replace function public.ops_schedule(p_from date, p_to date)
returns jsonb
language plpgsql
stable
security definer
set search_path = ops, public
as $$
declare
  v_events jsonb := '[]'::jsonb;
begin
  if ops.is_field_engineer() and not public.workspace_is_admin() then
    raise exception 'app: You cannot see the schedule.';
  end if;
  if not (public.workspace_can('operations', 'view') or public.workspace_is_admin()) then
    raise exception 'app: You cannot see the schedule.';
  end if;
  if p_from is null or p_to is null or p_to < p_from or p_to > p_from + 45 then
    raise exception 'app: Choose a shorter range.';
  end if;

  v_events := v_events || coalesce((
    select jsonb_agg(jsonb_build_object(
      'rowKind', 'engineer', 'rowId', ir.resource_id, 'day', ir.day,
      'kind', 'job', 'label', i.order_number, 'href', '/operations/installs/' || i.id,
      'startsAt', null, 'endsAt', null, 'durationMinutes', null, 'eventKey', 'install:' || i.id
    ))
    from ops.install_reservations ir
    join ops.installs i on i.id = ir.install_id
    where ir.day between p_from and p_to
      and i.status <> 'cancelled'
      and i.archived_at is null
  ), '[]'::jsonb);

  v_events := v_events || coalesce((
    select jsonb_agg(jsonb_build_object(
      'rowKind', 'engineer', 'rowId', rv.resource_id, 'day', rv.day,
      'kind', 'job', 'label', coalesce(j.cin7_order_number, j.cin7_number, 'Job'),
      'href', '/operations/jobs/' || j.id,
      'startsAt', null, 'endsAt', null, 'durationMinutes', null, 'eventKey', 'job:' || j.id
    ))
    from ops.reservations rv
    join ops.install_jobs j on j.id = rv.job_id
    where rv.day between p_from and p_to
  ), '[]'::jsonb);

  v_events := v_events || coalesce((
    select jsonb_agg(jsonb_build_object(
      'rowKind', 'engineer', 'rowId', u.resource_id, 'day', d::date,
      'kind', 'absence', 'label', u.reason, 'href', null,
      'startsAt', null, 'endsAt', null, 'durationMinutes', null, 'eventKey', 'away:' || u.id
    ))
    from ops.unavailability u
    cross join lateral generate_series(greatest(u.starts_on, p_from), least(u.ends_on, p_to), interval '1 day') d
    where u.ends_on >= p_from and u.starts_on <= p_to
  ), '[]'::jsonb);

  v_events := v_events || coalesce((
    select jsonb_agg(jsonb_build_object(
      'rowKind', 'engineer', 'rowId', r.id, 'day', d::date,
      'kind', 'absence', 'label', e.entry_type, 'href', '/people/calendar',
      'startsAt', null, 'endsAt', null, 'durationMinutes', null, 'eventKey', 'leave:' || e.id
    ))
    from public.calendar_entries e
    join ops.resources r on r.profile_id = e.profile_id
    cross join lateral generate_series(greatest(e.starts_on, p_from), least(e.ends_on, p_to), interval '1 day') d
    where e.request_status = 'confirmed'
      and e.entry_type in ('annual_leave', 'sick', 'other_absence')
      and e.ends_on >= p_from and e.starts_on <= p_to
  ), '[]'::jsonb);

  v_events := v_events || coalesce((
    select jsonb_agg(jsonb_build_object(
      'rowKind', 'van', 'rowId', v.id, 'day', d::date,
      'kind', 'booking', 'label', i.order_number, 'href', '/operations/installs/' || i.id,
      'startsAt', null, 'endsAt', null, 'durationMinutes', null, 'eventKey', 'install:' || i.id
    ))
    from ops.visit_sheets s
    join ops.installs i on i.id = s.install_id
    join ops.vans v
      on regexp_replace(upper(v.registration), '[[:space:]]', '', 'g')
       = regexp_replace(upper(s.vehicle_reg), '[[:space:]]', '', 'g')
    cross join lateral generate_series(i.start_on, i.end_on, interval '1 day') d
    where v.active
      and s.vehicle_reg is not null
      and i.start_on is not null
      and i.end_on is not null
      and i.status <> 'cancelled'
      and i.archived_at is null
      and i.end_on >= p_from
      and i.start_on <= p_to
      and d::date between p_from and p_to
  ), '[]'::jsonb);

  if to_regclass('svc.visits') is not null then
    v_events := v_events || coalesce((
      select jsonb_agg(jsonb_build_object(
        'rowKind', 'engineer',
        'rowId', a.resource_id,
        'day', v.visit_on,
        'kind', 'service',
        'label', trim(both ' ' from concat(
          'Service',
          case when v.window_start is not null then ' ' || to_char(v.window_start, 'HH24:MI') else '' end,
          ' · ',
          s.customer_name
        )),
        'href', '/service/visits/' || v.id,
        'startsAt', to_char(v.window_start, 'HH24:MI'),
        'endsAt', to_char(v.window_end, 'HH24:MI'),
        'durationMinutes', v.duration_minutes,
        'eventKey', 'visit:' || v.id
      ))
      from svc.visit_assignees a
      join svc.visits v on v.id = a.visit_id
      join svc.sites s on s.id = v.site_id
      where v.visit_on between p_from and p_to
    ), '[]'::jsonb);
  end if;

  if to_regclass('svc.visit_vans') is not null then
    v_events := v_events || coalesce((
      select jsonb_agg(jsonb_build_object(
        'rowKind', 'van',
        'rowId', link.van_id,
        'day', v.visit_on,
        'kind', 'service',
        'label', trim(both ' ' from concat(
          'Service',
          case when v.window_start is not null then ' ' || to_char(v.window_start, 'HH24:MI') else '' end,
          ' · ',
          s.customer_name
        )),
        'href', '/service/visits/' || v.id,
        'startsAt', to_char(v.window_start, 'HH24:MI'),
        'endsAt', to_char(v.window_end, 'HH24:MI'),
        'durationMinutes', v.duration_minutes,
        'eventKey', 'visit:' || v.id
      ))
      from svc.visit_vans link
      join svc.visits v on v.id = link.visit_id
      join svc.sites s on s.id = v.site_id
      where v.visit_on between p_from and p_to
    ), '[]'::jsonb);
  end if;

  return jsonb_build_object(
    'engineers', coalesce((
      select jsonb_agg(jsonb_build_object('id', r.id, 'name', r.name, 'profileId', r.profile_id) order by r.name)
      from ops.resources r
      where r.status = 'active' and r.resource_type in ('installer', 'helper', 'driver')
    ), '[]'::jsonb),
    'vans', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', v.id, 'registration', v.registration, 'makeModel', v.make_model
      ) order by v.registration)
      from ops.vans v
      where v.active
    ), '[]'::jsonb),
    'events', v_events
  );
end;
$$;

create or replace function svc.overlap_warning(p_visit uuid)
returns text
language sql
stable
set search_path = svc, ops, public
as $$
  with mine as (
    select * from svc.visits where id = p_visit
  ),
  people as (
    select string_agg(
      r.name || ' at ' || s.customer_name || ' ('
        || to_char(other.window_start, 'HH24:MI') || '–' || to_char(other.window_end, 'HH24:MI') || ')',
      ', ' order by r.name, s.customer_name, other.window_start
    ) as listed
    from mine
    join svc.visit_assignees mine_a on mine_a.visit_id = mine.id
    join ops.resources r on r.id = mine_a.resource_id
    join svc.visit_assignees other_a on other_a.resource_id = mine_a.resource_id
    join svc.visits other on other.id = other_a.visit_id
    join svc.sites s on s.id = other.site_id
    where mine.window_start is not null
      and mine.window_end is not null
      and other.id is distinct from mine.id
      and other.visit_on = mine.visit_on
      and other.window_start is not null
      and other.window_end is not null
      and other.window_start < mine.window_end
      and mine.window_start < other.window_end
  ),
  vehicle_hits as (
    select distinct hit
    from mine
    join svc.visit_vans mine_v on mine_v.visit_id = mine.id
    join ops.vans van on van.id = mine_v.van_id
    cross join lateral (
      select van.registration || coalesce(' · ' || van.make_model, '')
        || ' at ' || site.customer_name || ' ('
        || case
             when mine.window_start is null or mine.window_end is null
               or other.window_start is null or other.window_end is null
             then 'all day'
             else to_char(other.window_start, 'HH24:MI') || '–' || to_char(other.window_end, 'HH24:MI')
           end
        || ')' as hit
      from svc.visit_vans other_v
      join svc.visits other on other.id = other_v.visit_id
      join svc.sites site on site.id = other.site_id
      where other_v.van_id = van.id
        and other.id is distinct from mine.id
        and other.visit_on = mine.visit_on
        and (
          mine.window_start is null or mine.window_end is null
          or other.window_start is null or other.window_end is null
          or (other.window_start < mine.window_end and mine.window_start < other.window_end)
        )
      union all
      select van.registration || ' on install ' || i.order_number
      from ops.visit_sheets sheet
      join ops.installs i on i.id = sheet.install_id
      where sheet.vehicle_reg is not null
        and regexp_replace(upper(sheet.vehicle_reg), '[[:space:]]', '', 'g')
          = regexp_replace(upper(van.registration), '[[:space:]]', '', 'g')
        and i.status <> 'cancelled'
        and i.archived_at is null
        and i.start_on is not null
        and i.end_on is not null
        and mine.visit_on between i.start_on and i.end_on
      union all
      select van.registration || ' on install ' || i.order_number
      from ops.install_reservations ir
      join ops.installs i on i.id = ir.install_id
      join ops.resources r on r.id = ir.resource_id
      where ir.day = mine.visit_on
        and r.resource_type = 'van'
        and i.status <> 'cancelled'
        and i.archived_at is null
        and regexp_replace(upper(r.name), '[[:space:]]', '', 'g') in (
          regexp_replace(upper(van.registration), '[[:space:]]', '', 'g'),
          nullif(regexp_replace(upper(coalesce(van.name, '')), '[[:space:]]', '', 'g'), '')
        )
      union all
      select van.registration || case u.reason
        when 'off_road' then ' is off road'
        when 'mot' then ' is in for MOT'
        else ' is in for service'
      end
      from ops.unavailability u
      join ops.resources r on r.id = u.resource_id
      where u.reason in ('off_road', 'service', 'mot')
        and mine.visit_on between u.starts_on and u.ends_on
        and regexp_replace(upper(r.name), '[[:space:]]', '', 'g') in (
          regexp_replace(upper(van.registration), '[[:space:]]', '', 'g'),
          nullif(regexp_replace(upper(coalesce(van.name, '')), '[[:space:]]', '', 'g'), '')
        )
      union all
      select van.registration || ' is not fit to drive'
      from ops.vehicle_flags flag
      where flag.van_id = van.id
        and flag.status = 'open'
        and flag.reason = 'unfit'
    ) hits(hit)
  ),
  vehicles as (
    select string_agg(hit, ', ' order by hit) as listed from vehicle_hits
  )
  select case
    when person_list.listed is null and vehicle_list.listed is null then null
    else 'app: These times overlap with ' || concat_ws(', ', person_list.listed, vehicle_list.listed) || '.'
  end
  from (select (select listed from people) as listed) person_list
  cross join (select (select listed from vehicles) as listed) vehicle_list;
$$;

create or replace function public.orbit_list_tasks()
returns jsonb
language plpgsql
stable
security definer
set search_path = core, public
as $$
declare
  v_rows jsonb;
begin
  if auth.uid() is null then
    raise exception 'app: You need to be signed in.';
  end if;

  select coalesce(jsonb_agg(row_data order by created_at desc), '[]'::jsonb)
  into v_rows
  from (
    select
      jsonb_build_object(
        'id', t.id,
        'module_id', t.module_id,
        'kind', t.kind,
        'title', t.title,
        'body', t.body,
        'status', t.status,
        'priority', t.priority,
        'due_at', t.due_at,
        'entity_schema', t.entity_schema,
        'entity_table', t.entity_table,
        'entity_id', t.entity_id,
        'assignee_id', t.assignee_id,
        'created_by', t.created_by,
        'created_at', t.created_at,
        'completed_at', t.completed_at
      ) as row_data,
      t.created_at
    from core.tasks t
    where t.assignee_id = auth.uid()
       or t.created_by = auth.uid()
       or core.has_ops_role(array['install_lead', 'admin_owner'])
    order by t.created_at desc
    limit 200
  ) listed;

  v_rows := coalesce(v_rows, '[]'::jsonb) || coalesce((
    select jsonb_agg(row_data order by due_on nulls last, created_at desc)
    from (
      select
        jsonb_build_object(
          'id', t.id,
          'module_id', 'operations',
          'kind', t.kind,
          'title', t.title,
          'body', t.body,
          'status', t.status,
          'priority', 'normal',
          'due_at', case when t.due_on is null then null else (t.due_on::timestamp + time '17:00') at time zone 'Europe/London' end,
          'entity_schema', 'ops',
          'entity_table', 'installs',
          'entity_id', t.install_id,
          'assignee_id', a.profile_id,
          'created_by', null,
          'created_at', t.created_at,
          'completed_at', t.completed_at
        ) as row_data,
        t.due_on,
        t.created_at
      from ops.install_prep_tasks t
      left join ops.install_prep_assignees a on a.task_id = t.id
      where t.status <> 'cancelled'
        and (
          a.profile_id = auth.uid()
          or (
            not ops.is_field_engineer()
            and (
              public.workspace_is_admin()
              or public.workspace_can('operations', 'view')
              or core.has_ops_role(array['install_lead', 'admin_owner'])
            )
          )
        )
    ) prep
  ), '[]'::jsonb);

  return v_rows;
end;
$$;

create or replace function public.order_tracker_open(p_token_hash text)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, public, ops, core
as $$
declare
  v_hash text := lower(btrim(coalesce(p_token_hash, '')));
  v_row ops.order_trackers%rowtype;
  v_install jsonb;
  v_photos jsonb;
begin
  if coalesce(auth.role(), '') is distinct from 'service_role' then
    raise exception 'app: You cannot open that tracking link.';
  end if;
  if v_hash !~ '^[0-9a-f]{64}$' then
    return null;
  end if;

  select * into v_row
  from ops.order_trackers
  where token_hash = v_hash
  for update;

  if not found or v_row.revoked_at is not null or v_row.expires_on <= now() then
    return null;
  end if;

  update ops.order_trackers
  set view_count = view_count + 1,
      last_viewed_at = now()
  where id = v_row.id;

  select jsonb_build_object('status', i.status, 'startOn', i.start_on)
    into v_install
  from ops.installs i
  where lower(i.order_number) = lower(v_row.order_number)
    and i.status in ('booked', 'scheduled', 'in_progress', 'completed')
    and i.archived_at is null
  order by case i.status
    when 'in_progress' then 0
    when 'scheduled' then 1
    when 'booked' then 2
    when 'completed' then 3
    else 4
  end, i.start_on desc nulls last
  limit 1;

  select coalesce(jsonb_agg(jsonb_build_object(
    'id', p.id,
    'caption', p.caption,
    'path', f.storage_path,
    'mime', coalesce(f.mime_type, 'image/jpeg'),
    'sortOrder', p.sort_order
  ) order by p.sort_order, p.created_at), '[]'::jsonb)
    into v_photos
  from ops.order_tracker_photos p
  join core.files f on f.id = p.file_id
  where p.tracker_id = v_row.id
    and p.visible
    and f.bucket = 'qc';

  return jsonb_build_object(
    'orderNumber', v_row.order_number,
    'saleId', v_row.cin7_sale_id,
    'expiresOn', v_row.expires_on,
    'snapshot', ops.tracker_public_snapshot(v_row.snapshot),
    'snapshotAt', v_row.snapshot_at,
    'install', v_install,
    'photos', coalesce(v_photos, '[]'::jsonb)
  );
end;
$$;


drop function if exists ops.rewrite_legacy_install_status();
drop function if exists ops.advance_install_on_access();
drop function if exists ops.sync_install_work(uuid);
drop function if exists ops.notify_install_staff(uuid, text, text);
drop function if exists ops.default_request_resources(integer, text, integer);
drop function if exists ops.apply_default_crew(date[], integer, uuid[]);
drop function if exists ops.work_due(date, text, timestamptz);
drop function if exists ops.installer_profile(uuid);
drop function if exists ops.install_resource_ids(jsonb);
drop function if exists ops.resource_json(uuid[]);
drop function if exists ops.named_installer(text);
drop function if exists public.install_ops_list();
drop function if exists public.install_work_save(uuid, boolean, jsonb, boolean);
drop function if exists public.install_work_board(uuid);
drop function if exists public.install_set_resources(uuid, uuid[]);
drop function if exists public.install_resource_choices();
drop function if exists public.install_booking_clashes(uuid);
drop table if exists ops.install_work_assignees;
drop table if exists ops.install_work_tasks;
