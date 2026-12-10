-- A service visit can occupy one or more fleet vans (ops.vans).
-- The day and window stay on svc.visits, so editing the time moves the van too.
-- Installs keep occupying a van through the job-sheet registration and van-resource
-- reservations. This does not rewrite those rows. The schedule reads both.

create table svc.visit_vans (
  visit_id uuid not null references svc.visits (id) on delete cascade,
  van_id uuid not null references ops.vans (id) on delete restrict,
  primary key (visit_id, van_id)
);

create index visit_vans_van_idx on svc.visit_vans (van_id);

comment on table svc.visit_vans is
  'Fleet vans a service visit occupies. Day and window stay on svc.visits. Install van occupancy stays on the job sheet and install reservations.';

alter table svc.visit_vans enable row level security;
revoke all on svc.visit_vans from public, anon, authenticated;
grant all on svc.visit_vans to service_role;

create or replace function svc.apply_visit_vans(p_visit uuid, p_payload jsonb)
returns void
language plpgsql
security definer
set search_path = svc, ops, public
as $$
declare
  v_ids uuid[] := '{}';
begin
  if p_visit is null or p_payload is null or not (p_payload ? 'vanIds') then
    return;
  end if;
  begin
    select coalesce(array_agg(distinct value::uuid), '{}')
    into v_ids
    from jsonb_array_elements_text(coalesce(p_payload->'vanIds', '[]'::jsonb)) as listed(value)
    where btrim(value) <> '';
  exception when invalid_text_representation then
    raise exception 'app: Choose a vehicle.';
  end;
  if cardinality(v_ids) > 6 then
    raise exception 'app: Choose fewer vehicles.';
  end if;
  if exists (
    select 1
    from unnest(v_ids) as wanted(id)
    where not exists (
      select 1
      from ops.vans van
      where van.id = wanted.id
        and (
          van.active
          or exists (
            select 1 from svc.visit_vans kept
            where kept.visit_id = p_visit and kept.van_id = wanted.id
          )
        )
    )
  ) then
    raise exception 'app: Choose a vehicle.';
  end if;
  delete from svc.visit_vans
  where visit_id = p_visit and not (van_id = any (v_ids));
  insert into svc.visit_vans (visit_id, van_id)
  select p_visit, listed.id
  from unnest(v_ids) as listed(id)
  on conflict do nothing;
end;
$$;

revoke all on function svc.apply_visit_vans(uuid, jsonb) from public, anon, authenticated;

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

revoke all on function svc.overlap_warning(uuid) from public, anon, authenticated;

create or replace function public.service_visit_save(p_id uuid, p_payload jsonb)
returns uuid
language plpgsql
security definer
set search_path = svc, public
as $$
declare
  v_id uuid;
  v_warning text;
begin
  if not svc.office('edit') then
    raise exception 'app: You cannot change service visits.';
  end if;
  v_id := public.service_visit_save_body(p_id, p_payload);
  perform svc.apply_visit_vans(v_id, p_payload);
  if coalesce(p_payload->>'confirmOverlap', '') is distinct from 'true' then
    v_warning := svc.overlap_warning(v_id);
    if v_warning is not null then
      raise exception '%', v_warning;
    end if;
  end if;
  return v_id;
end;
$$;

create or replace function public.service_vans()
returns jsonb
language plpgsql
stable
security definer
set search_path = svc, ops, public
as $$
begin
  if not svc.office('view') then
    raise exception 'app: You cannot see service visits.';
  end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object(
      'id', van.id,
      'name', trim(both ' ' from concat(
        van.registration,
        case when van.make_model is not null then ' · ' || van.make_model else '' end
      ))
    ) order by van.registration)
    from ops.vans van
    where van.active
  ), '[]'::jsonb);
end;
$$;

revoke all on function public.service_vans() from public, anon;
grant execute on function public.service_vans() to authenticated, service_role;

create or replace function svc.visit_json(p_visit uuid)
returns jsonb
language plpgsql
stable
set search_path = svc, ops, public
as $$
declare
  v_row svc.visits%rowtype;
  v_site svc.sites%rowtype;
  v_contact svc.site_contacts%rowtype;
begin
  select * into v_row from svc.visits where id = p_visit;
  if v_row.id is null then
    return null;
  end if;
  select * into v_site from svc.sites where id = v_row.site_id;
  select * into v_contact
  from svc.site_contacts
  where site_id = v_site.id and is_primary
  order by created_at
  limit 1;
  return jsonb_build_object(
    'id', v_row.id,
    'siteId', v_site.id,
    'customerName', v_site.customer_name,
    'addressLine1', v_site.address_line1,
    'addressLine2', v_site.address_line2,
    'city', v_site.city,
    'postcode', v_site.postcode,
    'latitude', v_site.latitude,
    'longitude', v_site.longitude,
    'contactName', v_contact.name,
    'contactPhone', v_contact.phone,
    'contactEmail', v_contact.email,
    'visitType', v_row.visit_type,
    'source', v_row.source,
    'notes', v_row.notes,
    'cin7OrderNumber', v_row.cin7_order_number,
    'hubspotTicket', v_row.hubspot_ticket,
    'visitOn', v_row.visit_on,
    'scheduledFor', v_row.scheduled_for,
    'windowStart', to_char(v_row.window_start, 'HH24:MI'),
    'windowEnd', to_char(v_row.window_end, 'HH24:MI'),
    'durationMinutes', v_row.duration_minutes,
    'reportedAt', v_row.reported_at,
    'arrivedAt', v_row.arrived_at,
    'completedAt', v_row.completed_at,
    'status', v_row.status,
    'incompleteReason', v_row.incomplete_reason,
    'completionNote', v_row.completion_note,
    'assignees', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', r.id, 'name', r.name, 'stopOrder', a.stop_order
      ) order by a.stop_order, r.name)
      from svc.visit_assignees a
      join ops.resources r on r.id = a.resource_id
      where a.visit_id = v_row.id
    ), '[]'::jsonb),
    'vehicles', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', van.id,
        'name', trim(both ' ' from concat(
          van.registration,
          case when van.make_model is not null then ' · ' || van.make_model else '' end
        ))
      ) order by van.registration)
      from svc.visit_vans link
      join ops.vans van on van.id = link.van_id
      where link.visit_id = v_row.id
    ), '[]'::jsonb),
    'lines', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', l.id, 'kind', l.kind, 'sku', l.sku, 'serial', l.serial,
        'fault', l.fault, 'parts', l.parts, 'description', l.description
      ) order by l.sort_order, l.id)
      from svc.visit_lines l
      where l.visit_id = v_row.id
    ), '[]'::jsonb),
    'assets', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', asset.id, 'make', asset.make, 'model', asset.model, 'serial', asset.serial
      ) order by asset.make, asset.model, asset.serial)
      from svc.visit_assets link
      join svc.assets asset on asset.id = link.asset_id
      where link.visit_id = v_row.id
    ), '[]'::jsonb),
    'photos', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', p.id, 'fileId', f.id, 'bucket', f.bucket, 'path', f.storage_path
      ) order by p.created_at)
      from svc.visit_photos p
      join core.files f on f.id = p.file_id
      where p.visit_id = v_row.id
    ), '[]'::jsonb)
  );
end;
$$;

revoke all on function svc.visit_json(uuid) from public, anon, authenticated;

create or replace function public.service_board(p_from date, p_to date)
returns jsonb
language plpgsql
stable
security definer
set search_path = svc, ops, public
as $$
declare
  v_people jsonb;
  v_vehicles jsonb;
  v_conflicts jsonb;
  v_stops jsonb;
begin
  if not svc.office('view') then
    raise exception 'app: You cannot see service visits.';
  end if;
  if p_from is null or p_to is null or p_to < p_from or p_to > p_from + 13 then
    raise exception 'app: Choose a week.';
  end if;

  select coalesce(jsonb_agg(jsonb_build_object('id', id, 'name', name) order by name), '[]'::jsonb)
  into v_people
  from (
    select r.id, r.name
    from ops.resources r
    where r.status = 'active' and r.resource_type in ('installer', 'helper', 'driver')
    union
    select r.id, r.name
    from svc.visit_assignees a
    join svc.visits v on v.id = a.visit_id
    join ops.resources r on r.id = a.resource_id
    where v.visit_on between p_from and p_to
  ) people;

  select coalesce(jsonb_agg(jsonb_build_object('id', id, 'name', name) order by name), '[]'::jsonb)
  into v_vehicles
  from (
    select van.id,
      trim(both ' ' from concat(
        van.registration,
        case when van.make_model is not null then ' · ' || van.make_model else '' end
      )) as name
    from ops.vans van
    where van.active
    union
    select van.id,
      trim(both ' ' from concat(
        van.registration,
        case when van.make_model is not null then ' · ' || van.make_model else '' end
      ))
    from svc.visit_vans link
    join svc.visits v on v.id = link.visit_id
    join ops.vans van on van.id = link.van_id
    where v.visit_on between p_from and p_to
  ) vehicles;

  select coalesce(jsonb_agg(jsonb_build_object(
    'resourceId', c.resource_id,
    'day', c.day,
    'kind', c.kind,
    'label', c.label,
    'href', c.href
  )), '[]'::jsonb)
  into v_conflicts
  from (
    select r.id as resource_id, d::date as day, hit.kind, hit.label, hit.href
    from ops.resources r
    cross join generate_series(p_from, p_to, interval '1 day') d
    cross join lateral (
      select kind, label, href
      from ops.person_day_conflicts(r.id, d::date, null)
      where kind in ('install', 'leave')
    ) hit
    where r.resource_type in ('installer', 'helper', 'driver')
  ) c;

  select coalesce(jsonb_agg(jsonb_build_object(
    'id', v.id,
    'resourceId', a.resource_id,
    'day', v.visit_on,
    'stopOrder', coalesce(a.stop_order, 0),
    'customerName', s.customer_name,
    'postcode', s.postcode,
    'city', s.city,
    'visitType', v.visit_type,
    'status', v.status,
    'durationMinutes', v.duration_minutes,
    'windowStart', to_char(v.window_start, 'HH24:MI'),
    'windowEnd', to_char(v.window_end, 'HH24:MI'),
    'assigneeCount', (select count(*) from svc.visit_assignees counted where counted.visit_id = v.id)
  ) order by v.visit_on, a.stop_order nulls last, s.customer_name), '[]'::jsonb)
  into v_stops
  from svc.visits v
  join svc.sites s on s.id = v.site_id
  left join svc.visit_assignees a on a.visit_id = v.id
  where v.visit_on between p_from and p_to;

  v_stops := v_stops || coalesce((
    select jsonb_agg(jsonb_build_object(
      'id', v.id,
      'resourceId', link.van_id,
      'day', v.visit_on,
      'stopOrder', 0,
      'customerName', s.customer_name,
      'postcode', s.postcode,
      'city', s.city,
      'visitType', v.visit_type,
      'status', v.status,
      'durationMinutes', v.duration_minutes,
      'windowStart', to_char(v.window_start, 'HH24:MI'),
      'windowEnd', to_char(v.window_end, 'HH24:MI'),
      'assigneeCount', (select count(*) from svc.visit_assignees counted where counted.visit_id = v.id)
    ) order by v.visit_on, s.customer_name)
    from svc.visit_vans link
    join svc.visits v on v.id = link.visit_id
    join svc.sites s on s.id = v.site_id
    where v.visit_on between p_from and p_to
  ), '[]'::jsonb);

  return jsonb_build_object(
    'from', p_from,
    'to', p_to,
    'canEdit', svc.office('edit'),
    'people', v_people,
    'vehicles', v_vehicles,
    'conflicts', v_conflicts,
    'stops', v_stops
  );
end;
$$;

revoke all on function public.service_board(date, date) from public, anon;
grant execute on function public.service_board(date, date) to authenticated, service_role;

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
  if p_from is null or p_to is null or p_to < p_from or p_to > p_from + 21 then
    raise exception 'app: Choose a week.';
  end if;

  v_events := v_events || coalesce((
    select jsonb_agg(jsonb_build_object(
      'rowKind', 'engineer', 'rowId', ir.resource_id, 'day', ir.day,
      'kind', 'job', 'label', i.order_number, 'href', '/operations/installs/' || i.id
    ))
    from ops.install_reservations ir
    join ops.installs i on i.id = ir.install_id
    where ir.day between p_from and p_to
      and i.status <> 'cancelled'
      and i.archived_at is null
      and extract(isodow from ir.day) < 6
  ), '[]'::jsonb);

  v_events := v_events || coalesce((
    select jsonb_agg(jsonb_build_object(
      'rowKind', 'engineer', 'rowId', rv.resource_id, 'day', rv.day,
      'kind', 'job', 'label', coalesce(j.cin7_order_number, j.cin7_number, 'Job'),
      'href', '/operations/jobs/' || j.id
    ))
    from ops.reservations rv
    join ops.install_jobs j on j.id = rv.job_id
    where rv.day between p_from and p_to
      and extract(isodow from rv.day) < 6
  ), '[]'::jsonb);

  v_events := v_events || coalesce((
    select jsonb_agg(jsonb_build_object(
      'rowKind', 'engineer', 'rowId', u.resource_id, 'day', d::date,
      'kind', 'absence', 'label', u.reason, 'href', null
    ))
    from ops.unavailability u
    cross join lateral generate_series(greatest(u.starts_on, p_from), least(u.ends_on, p_to), interval '1 day') d
    where u.ends_on >= p_from and u.starts_on <= p_to
      and extract(isodow from d) < 6
  ), '[]'::jsonb);

  v_events := v_events || coalesce((
    select jsonb_agg(jsonb_build_object(
      'rowKind', 'engineer', 'rowId', r.id, 'day', d::date,
      'kind', 'absence', 'label', e.entry_type, 'href', '/people/calendar'
    ))
    from public.calendar_entries e
    join ops.resources r on r.profile_id = e.profile_id
    cross join lateral generate_series(greatest(e.starts_on, p_from), least(e.ends_on, p_to), interval '1 day') d
    where e.request_status = 'confirmed'
      and e.entry_type in ('annual_leave', 'sick', 'other_absence')
      and e.ends_on >= p_from and e.starts_on <= p_to
      and extract(isodow from d) < 6
  ), '[]'::jsonb);

  v_events := v_events || coalesce((
    select jsonb_agg(jsonb_build_object(
      'rowKind', 'van', 'rowId', v.id, 'day', d::date,
      'kind', 'booking', 'label', i.order_number, 'href', '/operations/installs/' || i.id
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
      and extract(isodow from d) < 6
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
        'href', '/service/visits/' || v.id
      ))
      from svc.visit_assignees a
      join svc.visits v on v.id = a.visit_id
      join svc.sites s on s.id = v.site_id
      where v.visit_on between p_from and p_to
        and extract(isodow from v.visit_on) < 6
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
        'href', '/service/visits/' || v.id
      ))
      from svc.visit_vans link
      join svc.visits v on v.id = link.visit_id
      join svc.sites s on s.id = v.site_id
      where v.visit_on between p_from and p_to
        and extract(isodow from v.visit_on) < 6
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

revoke all on function public.ops_schedule(date, date) from public, anon;
grant execute on function public.ops_schedule(date, date) to authenticated, service_role;
