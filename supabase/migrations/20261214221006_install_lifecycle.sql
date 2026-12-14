-- Install lifecycle: long jobs are requests, one status list, crew defaults, and ops tasks.
-- Does not email customers or call Cin7. In-app notices only.

alter table ops.installs drop constraint installs_status_check;

alter table ops.installs add constraint installs_status_check check (
  status in (
    'quoting', 'requested', 'form_sent', 'form_done', 'qc', 'in_progress',
    'awaiting_feedback', 'completed', 'cancelled', 'booked', 'scheduled'
  )
);

update ops.installs
set status = case
  when access_submitted_at is not null then 'form_done'
  else 'form_sent'
end
where status in ('booked', 'scheduled');

alter table ops.installs drop constraint installs_status_check;

alter table ops.installs add constraint installs_status_check check (
  status in (
    'quoting', 'requested', 'form_sent', 'form_done', 'qc', 'in_progress',
    'awaiting_feedback', 'completed', 'cancelled'
  )
);

create or replace function ops.rewrite_legacy_install_status()
returns trigger
language plpgsql
set search_path = ops, public
as $$
begin
  if new.status in ('booked', 'scheduled') then
    new.status := case when new.access_submitted_at is not null then 'form_done' else 'form_sent' end;
  end if;
  return new;
end;
$$;

drop trigger if exists installs_rewrite_legacy_status on ops.installs;
create trigger installs_rewrite_legacy_status
before insert or update of status, access_submitted_at on ops.installs
for each row execute function ops.rewrite_legacy_install_status();

create or replace function ops.advance_install_on_access()
returns trigger
language plpgsql
set search_path = ops, public
as $$
begin
  if new.access_submitted_at is not null
     and old.access_submitted_at is null
     and new.status = 'form_sent' then
    new.status := 'form_done';
  end if;
  return new;
end;
$$;

drop trigger if exists installs_access_advances_status on ops.installs;
create trigger installs_access_advances_status
before update of access_submitted_at on ops.installs
for each row execute function ops.advance_install_on_access();

alter table ops.install_reservations add column if not exists id uuid default gen_random_uuid();
update ops.install_reservations set id = gen_random_uuid() where id is null;
alter table ops.install_reservations alter column id set not null;
alter table ops.install_reservations drop constraint install_reservations_pkey;
alter table ops.install_reservations add constraint install_reservations_pkey primary key (id);
create unique index install_reservations_install_resource_day_uidx
  on ops.install_reservations (install_id, resource_id, day);
create index install_reservations_resource_day_idx
  on ops.install_reservations (resource_id, day);

create table ops.install_work_tasks (
  id uuid primary key default gen_random_uuid(),
  install_id uuid not null references ops.installs (id) on delete cascade,
  kind text not null check (kind in ('hotel', 'qc', 'kit')),
  title text not null,
  status text not null default 'open' check (status in ('open', 'done', 'cancelled')),
  due_at timestamptz not null,
  completed_at timestamptz,
  completed_by uuid references public.profiles (id) on delete set null,
  was_late boolean not null default false,
  items jsonb not null default '[]'::jsonb,
  order_needed boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (install_id, kind)
);

create table ops.install_work_assignees (
  task_id uuid not null references ops.install_work_tasks (id) on delete cascade,
  profile_id uuid not null references public.profiles (id) on delete cascade,
  primary key (task_id, profile_id)
);

create index install_work_tasks_due_idx on ops.install_work_tasks (status, due_at);

alter table ops.install_work_tasks enable row level security;
alter table ops.install_work_assignees enable row level security;
revoke all on ops.install_work_tasks, ops.install_work_assignees from public, anon, authenticated;
grant all on ops.install_work_tasks, ops.install_work_assignees to service_role;

comment on table ops.install_work_tasks is
  'Hotel, QC, and kit tasks for a confirmed install. completed_at and was_late record a late finish.';

create or replace function ops.named_installer(p_token text)
returns uuid
language sql
stable
set search_path = ops, public
as $$
  select r.id
  from ops.resources r
  left join public.profiles p on p.id = r.profile_id
  where r.status = 'active'
    and r.resource_type = 'installer'
    and (
      coalesce(p.full_name, '') ~* ('(^|[^[:alpha:]])' || p_token || '([^[:alpha:]]|$)')
      or r.name ~* ('(^|[^[:alpha:]])' || p_token || '([^[:alpha:]]|$)')
    )
  order by
    case
      when p.full_name ~* ('^' || p_token || '[[:space:]]') then 0
      when r.name ~* ('^' || p_token || '([^[:alpha:]]|$)') then 1
      else 2
    end,
    r.name
  limit 1;
$$;

create or replace function ops.resource_json(p_ids uuid[])
returns jsonb
language sql
stable
set search_path = ops, public
as $$
  select coalesce(jsonb_agg(jsonb_build_object(
    'id', r.id, 'name', r.name, 'resourceType', r.resource_type
  ) order by r.resource_type, r.name), '[]'::jsonb)
  from ops.resources r
  where r.id = any (coalesce(p_ids, '{}'::uuid[]));
$$;

create or replace function ops.install_resource_ids(p_resources jsonb)
returns uuid[]
language sql
stable
set search_path = ops, public
as $$
  select coalesce(array_agg(distinct (item->>'id')::uuid), '{}'::uuid[])
  from jsonb_array_elements(case when jsonb_typeof(p_resources) = 'array' then p_resources else '[]'::jsonb end) item
  where coalesce(item->>'id', '') ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$';
$$;

create or replace function ops.work_due(p_start date, p_kind text, p_now timestamptz)
returns timestamptz
language plpgsql
stable
set search_path = ops, public
as $$
declare
  v_start timestamptz := (p_start::timestamp + time '08:00') at time zone 'Europe/London';
  v_due timestamptz;
begin
  if p_kind = 'hotel' then
    v_due := v_start - interval '7 days';
    if v_due < p_now then
      return p_now;
    end if;
    return v_due;
  elsif p_kind = 'qc' then
    return v_start - interval '24 hours';
  end if;
  return v_start - interval '48 hours';
end;
$$;

create or replace function ops.apply_default_crew(p_days date[], p_crew integer, p_ids uuid[])
returns uuid[]
language plpgsql
stable
set search_path = ops, public
as $$
declare
  v_lewis uuid := ops.named_installer('lewis');
  v_christian uuid := ops.named_installer('christian');
  v_installers uuid[] := '{}';
  v_rest uuid[] := '{}';
  v_pref uuid[] := '{}';
  v_id uuid;
  v_keep integer;
begin
  if p_ids is null then
    return null;
  end if;
  foreach v_id in array p_ids loop
    if exists (
      select 1 from ops.resources r
      where r.id = v_id and r.resource_type = 'installer'
    ) then
      v_installers := v_installers || v_id;
    else
      v_rest := v_rest || v_id;
    end if;
  end loop;
  v_keep := coalesce(array_length(v_installers, 1), 0);
  if v_keep = 0 then
    return p_ids;
  end if;
  if v_lewis is not null and ops.resource_free_for_days(v_lewis, p_days) then
    v_pref := v_pref || v_lewis;
  end if;
  if greatest(coalesce(p_crew, 1), 1) >= 2
     and v_christian is not null
     and v_christian is distinct from v_lewis
     and ops.resource_free_for_days(v_christian, p_days) then
    v_pref := v_pref || v_christian;
  end if;
  foreach v_id in array v_installers loop
    if not (v_id = any (v_pref)) then
      v_pref := v_pref || v_id;
    end if;
  end loop;
  v_pref := v_pref[1:v_keep];
  return v_rest || v_pref;
end;
$$;

create or replace function ops.default_request_resources(p_crew integer, p_van_size text, p_van_count integer)
returns uuid[]
language plpgsql
stable
set search_path = ops, public
as $$
declare
  v_ids uuid[] := '{}';
  v_id uuid;
  v_lewis uuid := ops.named_installer('lewis');
  v_christian uuid := ops.named_installer('christian');
begin
  for v_id in
    select r.id
    from ops.resources r
    where r.resource_type = 'van'
      and r.status = 'active'
      and (
        (p_van_size = 'crafter' and r.name ilike '%crafter%')
        or (coalesce(p_van_size, 'small') <> 'crafter' and r.name not ilike '%crafter%')
      )
    order by r.name
    limit greatest(coalesce(p_van_count, 1), 0)
  loop
    v_ids := v_ids || v_id;
  end loop;
  if v_lewis is not null then
    v_ids := v_ids || v_lewis;
  end if;
  if greatest(coalesce(p_crew, 1), 1) >= 2
     and v_christian is not null
     and v_christian is distinct from v_lewis then
    v_ids := v_ids || v_christian;
  end if;
  return v_ids;
end;
$$;

create or replace function ops.installer_profile(p_resource uuid)
returns uuid
language sql
stable
set search_path = ops, public
as $$
  select coalesce(
    (
      select p.id
      from public.profiles p
      join ops.resources r on r.id = p_resource
      where p.is_active
        and (
          (r.name ~* '(^|[^[:alpha:]])lewis([^[:alpha:]]|$)' and p.full_name ~* '^lewis[[:space:]]')
          or (r.name ~* '(^|[^[:alpha:]])christian([^[:alpha:]]|$)' and p.full_name ~* '^christian[[:space:]]')
        )
      order by p.full_name
      limit 1
    ),
    (select profile_id from ops.resources where id = p_resource)
  );
$$;

create or replace function ops.notify_install_staff(p_install uuid, p_title text, p_body text)
returns void
language plpgsql
security definer
set search_path = core, ops, public
as $$
begin
  insert into core.notifications (
    user_id, title, body, kind, channel, link, entity_schema, entity_table, entity_id
  )
  select p.id, left(btrim(p_title), 200), left(btrim(p_body), 500), 'install', 'in_app',
    '/operations/installs/' || p_install::text, 'ops', 'installs', p_install
  from ops.install_notify_recipients r
  join public.profiles p on p.id = r.profile_id
  where p.is_active;
exception when others then
  raise warning 'Install staff notice was not stored';
end;
$$;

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
  if v_left >= 4 then
    if p_start is null or extract(isodow from p_start) >= 6 then
      return 'Weekend';
    end if;
    return null;
  end if;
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

create or replace function ops.sync_install_work(p_install uuid)
returns void
language plpgsql
security definer
set search_path = ops, public
as $$
declare
  v_row ops.installs%rowtype;
  v_quote ops.install_quotes%rowtype;
  v_local boolean := false;
  v_ids uuid[];
  v_people uuid[];
  v_alex uuid;
  v_kind text;
  v_status text;
  v_task uuid;
  v_due timestamptz;
  v_title text;
  v_items jsonb := '[]'::jsonb;
begin
  select * into v_row from ops.installs where id = p_install for update;
  if v_row.id is null then
    return;
  end if;
  if v_row.status in ('cancelled', 'quoting', 'requested') or v_row.start_on is null then
    update ops.install_work_tasks
    set status = 'cancelled', updated_at = now()
    where install_id = p_install and status = 'open';
    return;
  end if;
  select * into v_quote from ops.install_quotes where id = v_row.quote_id;
  v_local := ops.install_quote_is_local(coalesce(v_quote.payload, '{}'::jsonb));
  if v_local then
    update ops.install_work_tasks
    set status = 'cancelled', updated_at = now()
    where install_id = p_install and kind = 'hotel' and status = 'open';
  end if;
  select p.id into v_alex
  from public.profiles p
  where lower(btrim(p.full_name)) = 'alex ives'
    and p.is_active
    and (
      select count(*) from public.profiles same
      where lower(btrim(same.full_name)) = 'alex ives' and same.is_active
    ) = 1;
  v_ids := ops.install_resource_ids(v_row.resources);
  select coalesce(array_agg(distinct ops.installer_profile(r.id)), '{}')
  into v_people
  from ops.resources r
  where r.id = any (v_ids)
    and r.resource_type in ('installer', 'helper', 'driver')
    and ops.installer_profile(r.id) is not null;

  foreach v_kind in array '{hotel,qc,kit}'::text[] loop
    if v_kind = 'hotel' and v_local then
      continue;
    end if;
    v_due := ops.work_due(v_row.start_on, v_kind, now());
    v_title := case v_kind
      when 'hotel' then 'Book hotel for installers'
      when 'qc' then 'QC check'
      else 'Kit check'
    end;
    v_items := case when v_kind = 'kit' then jsonb_build_array(
      jsonb_build_object('key', 'stair_climber_battery', 'label', 'Electric stair climber battery charged', 'done', false),
      jsonb_build_object('key', 'jigsaw_blades', 'label', 'Enough of the right jigsaw blades for cutting the floor tiles', 'done', false),
      jsonb_build_object('key', 'protective_sheeting', 'label', 'Enough protective sheeting', 'done', false)
    ) else '[]'::jsonb end;
    insert into ops.install_work_tasks (install_id, kind, title, status, due_at, items)
    values (p_install, v_kind, v_title, 'open', v_due, v_items)
    on conflict (install_id, kind) do update
    set due_at = case when ops.install_work_tasks.status = 'open' then excluded.due_at else ops.install_work_tasks.due_at end,
        title = excluded.title,
        status = case
          when ops.install_work_tasks.status = 'done' then 'done'
          else 'open'
        end,
        updated_at = now()
    returning id, status into v_task, v_status;
    if v_status = 'open' then
      delete from ops.install_work_assignees where task_id = v_task;
      if (select kind from ops.install_work_tasks where id = v_task) = 'hotel' and v_alex is not null then
        insert into ops.install_work_assignees (task_id, profile_id) values (v_task, v_alex);
      elsif (select kind from ops.install_work_tasks where id = v_task) <> 'hotel' then
        insert into ops.install_work_assignees (task_id, profile_id)
        select v_task, person
        from unnest(v_people) person
        where person is not null;
      end if;
    end if;
  end loop;
end;
$$;

revoke all on function ops.named_installer(text) from public, anon, authenticated;
revoke all on function ops.resource_json(uuid[]) from public, anon, authenticated;
revoke all on function ops.install_resource_ids(jsonb) from public, anon, authenticated;
revoke all on function ops.work_due(date, text, timestamptz) from public, anon, authenticated;
revoke all on function ops.apply_default_crew(date[], integer, uuid[]) from public, anon, authenticated;
revoke all on function ops.default_request_resources(integer, text, integer) from public, anon, authenticated;
revoke all on function ops.installer_profile(uuid) from public, anon, authenticated;
revoke all on function ops.notify_install_staff(uuid, text, text) from public, anon, authenticated;
revoke all on function ops.hold_install_resources(uuid, uuid[], date[]) from public, anon, authenticated;
revoke all on function ops.install_start_block(date, integer, boolean) from public, anon, authenticated;
revoke all on function ops.sync_install_work(uuid) from public, anon, authenticated;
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
  if v_total >= 4 and (not v_rebook or v_existing.status = 'requested') then
    v_end := v_days[array_length(v_days, 1)];
    v_requirements := coalesce(v_payload->'requirements', '{}'::jsonb);
    v_ids := ops.default_request_resources(
      greatest(coalesce((v_requirements->>'installers')::integer, 1), 1),
      coalesce(v_requirements->>'vanSize', 'small'),
      greatest(coalesce((v_requirements->>'vanCount')::integer, 1), 1)
    );
    v_resources := ops.resource_json(v_ids);
    if v_rebook then
      delete from ops.install_reservations where install_id = v_existing.id;
      update ops.installs set
        goods_net = (v_payload->>'goodsNet')::numeric,
        install_price = (v_payload->>'installPrice')::numeric,
        warranty_option = v_option,
        warranty_price = v_price,
        start_on = p_start,
        end_on = v_end,
        status = 'requested',
        resources = v_resources,
        crew = greatest(coalesce((v_requirements->>'installers')::integer, 1), 1),
        van_size = coalesce(v_requirements->>'vanSize', 'small'),
        van_count = greatest(coalesce((v_requirements->>'vanCount')::integer, 1), 1),
        updated_at = now()
      where id = v_existing.id;
      perform ops.notify_install_staff(v_existing.id, 'Install requested', coalesce(v_payload->>'customerName', 'Install'));
      return public.install_read(v_existing.id);
    end if;
    insert into ops.installs (
      quote_id, order_number, goods_net, install_price, warranty_option, warranty_price,
      start_on, end_on, customer_name, contact_name, contact_email, contact_phone, site_address,
      status, booking_rep_id, service_quote_id, proposal_path,
      flags, hq_build, site_install, crew, van_size, van_count, lines, cin7_sale_id, cin7_customer_id, resources
    ) values (
      v_quote.id, v_quote.order_number,
      (v_payload->>'goodsNet')::numeric, (v_payload->>'installPrice')::numeric,
      v_option, v_price, p_start, v_end,
      coalesce(v_payload->>'customerName', ''),
      v_payload->>'contactName', v_payload->>'contactEmail', v_payload->>'contactPhone', v_payload->>'siteAddress',
      'requested', auth.uid(),
      nullif(v_payload->>'serviceQuoteId', '')::uuid, v_payload->>'proposalPath',
      coalesce(v_payload->'flags', '[]'::jsonb),
      coalesce(v_payload->'hqBuild', '{}'::jsonb),
      coalesce(v_payload->'siteInstall', '{}'::jsonb),
      greatest(coalesce((v_requirements->>'installers')::integer, 1), 1),
      coalesce(v_requirements->>'vanSize', 'small'),
      greatest(coalesce((v_requirements->>'vanCount')::integer, 1), 1),
      coalesce(v_payload->'lines', '[]'::jsonb),
      v_payload->>'cin7SaleId', v_payload->>'cin7CustomerId',
      v_resources
    ) returning id into v_install;
    update ops.install_quotes set install_id = v_install where id = v_quote.id;
    perform ops.notify_install_staff(v_install, 'Install requested', coalesce(v_payload->>'customerName', 'Install'));
    return public.install_read(v_install);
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
  v_ids := ops.apply_default_crew(v_days, greatest(coalesce((v_requirements->>'installers')::integer, 1), 1), v_ids);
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
      status = case when status = 'requested' then 'form_sent' else status end,
      updated_at = now()
    where id = v_existing.id;
    perform ops.sync_install_prep(v_existing.id);
    perform ops.sync_install_work(v_existing.id);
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
    'form_sent', auth.uid(),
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
    perform ops.sync_install_work(v_install);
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

  if v_row.status = 'requested' then
    v_end := v_days[array_length(v_days, 1)];
    update ops.installs set start_on = p_start, end_on = v_end, updated_at = now() where id = v_row.id;
    update core.token_links
    set expires_at = (v_end::timestamp + time '23:59:59') at time zone 'UTC'
    where purpose = 'access_form' and entity_schema = 'ops' and entity_table = 'installs' and entity_id = v_row.id and revoked_at is null;
    return public.install_read(v_row.id);
  end if;

  delete from ops.install_reservations where install_id = v_row.id;
  v_ids := ops.install_resource_ids(v_row.resources);
  if coalesce(array_length(v_ids, 1), 0) > 0 then
    v_end := v_days[array_length(v_days, 1)];
    v_resources := ops.hold_install_resources(v_row.id, v_ids, v_days);
    update ops.installs set start_on = p_start, end_on = v_end, resources = v_resources, updated_at = now() where id = v_row.id;
    update core.token_links
    set expires_at = (v_end::timestamp + time '23:59:59') at time zone 'UTC'
    where purpose = 'access_form' and entity_schema = 'ops' and entity_table = 'installs' and entity_id = v_row.id and revoked_at is null;
    perform ops.sync_install_prep(v_row.id);
    perform ops.sync_install_work(v_row.id);
    return public.install_read(v_row.id);
  end if;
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
  v_ids := ops.apply_default_crew(v_days, v_row.crew, v_ids);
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
  perform ops.sync_install_work(v_row.id);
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
      if ops.install_start_block(v_day, v_total, ops.install_quote_is_local(v_payload)) is null and v_days[1] is not distinct from v_day and (v_total >= 4 or ops.pick_install_resources(
        v_days,
        greatest(coalesce((v_requirements->>'installers')::integer, 1), 1),
        greatest(coalesce((v_requirements->>'licensedDrivers')::integer, 0), 0),
        coalesce(v_requirements->>'vanSize', 'small'),
        greatest(coalesce((v_requirements->>'vanCount')::integer, 1), 1),
        coalesce((v_requirements->>'stairClimber')::boolean, false)
      ) is not null) then
        v_found := v_found || v_day;
      end if;
    end if;
    v_day := v_day + 1;
  end loop;
  return to_jsonb(v_found);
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
  update ops.install_work_tasks set status = 'cancelled', updated_at = now() where install_id = p_id and status = 'open';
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
      status = case when status in ('form_sent', 'form_done', 'qc', 'booked', 'scheduled') then 'in_progress' else status end,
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
      and i.status not in ('cancelled', 'requested', 'quoting')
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
      and i.status not in ('cancelled', 'requested', 'quoting')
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

  install_people as (
    select string_agg(distinct r.name || ' on install ' || i.order_number, ', ' order by r.name || ' on install ' || i.order_number) as listed
    from mine
    join svc.visit_assignees mine_a on mine_a.visit_id = mine.id
    join ops.install_reservations ir on ir.resource_id = mine_a.resource_id and ir.day = mine.visit_on
    join ops.installs i on i.id = ir.install_id
    join ops.resources r on r.id = mine_a.resource_id
    where i.archived_at is null
      and i.status not in ('cancelled', 'requested', 'quoting')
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
    when person_list.listed is null and vehicle_list.listed is null and install_list.listed is null then null
    else 'app: These times overlap with ' || concat_ws(', ', person_list.listed, install_list.listed, vehicle_list.listed) || '.'
  end
  from (select (select listed from people) as listed) person_list
  cross join (select (select listed from install_people) as listed) install_list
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


  v_rows := coalesce(v_rows, '[]'::jsonb) || coalesce((
    select jsonb_agg(row_data order by due_at nulls last, created_at desc)
    from (
      select
        jsonb_build_object(
          'id', t.id,
          'module_id', 'operations',
          'kind', t.kind,
          'title', t.title,
          'body', null,
          'status', t.status,
          'priority', 'normal',
          'due_at', t.due_at,
          'entity_schema', 'ops',
          'entity_table', 'installs',
          'entity_id', t.install_id,
          'assignee_id', a.profile_id,
          'created_by', null,
          'created_at', t.created_at,
          'completed_at', t.completed_at,
          'was_late', t.was_late
        ) as row_data,
        t.due_at,
        t.created_at
      from ops.install_work_tasks t
      left join ops.install_work_assignees a on a.task_id = t.id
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
    ) work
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
    and i.status in ('form_sent', 'form_done', 'qc', 'in_progress', 'awaiting_feedback', 'completed', 'booked', 'scheduled')
    and i.archived_at is null
  order by case i.status
    when 'in_progress' then 0
    when 'qc' then 1
    when 'form_done' then 2
    when 'form_sent' then 3
    when 'awaiting_feedback' then 4
    when 'completed' then 5
    else 6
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

create or replace function public.install_set_status(p_id uuid, p_status text)
returns jsonb
language plpgsql
security definer
set search_path = ops, core, public
as $$
declare
  v_row ops.installs%rowtype;
  v_ids uuid[];
  v_days date[];
  v_quote ops.install_quotes%rowtype;
  v_total integer;
  v_resources jsonb;
begin
  perform public.install_claim_engineer();
  if ops.is_field_engineer() and not public.workspace_is_admin() then
    raise exception 'app: You cannot change that install.';
  end if;
  if not public.workspace_can('operations', 'edit') then
    raise exception 'app: You cannot change that install.';
  end if;
  if p_status not in ('requested', 'form_sent', 'form_done', 'qc', 'in_progress', 'awaiting_feedback', 'completed', 'cancelled') then
    raise exception 'app: Choose a status.';
  end if;
  select * into v_row from ops.installs where id = p_id for update;
  if v_row.id is null then
    raise exception 'app: That install was not found.';
  end if;
  if v_row.status = 'quoting' and p_status <> 'cancelled' then
    raise exception 'app: Award the subcontractor quote before changing the status.';
  end if;
  if p_status = 'cancelled' then
    perform ops.finish_install_cancel(p_id, 'Cancelled from the operations status control.');
    return public.install_read(p_id);
  end if;
  if v_row.status = 'requested' and p_status = 'form_sent' then
    select * into v_quote from ops.install_quotes where id = v_row.quote_id;
    v_total := greatest(coalesce((v_quote.payload->>'totalDays')::integer, 1), 1);
    select coalesce(array_agg(day order by day), '{}') into v_days
    from ops.install_working_days(v_row.start_on, v_total, false) as day;
    v_ids := ops.install_resource_ids(v_row.resources);
    if coalesce(array_length(v_ids, 1), 0) = 0 then
      v_ids := ops.default_request_resources(v_row.crew, v_row.van_size, v_row.van_count);
    end if;
    if not exists (
      select 1 from ops.resources r
      where r.id = any (v_ids) and r.resource_type in ('installer', 'helper', 'driver')
    ) then
      raise exception 'app: Choose an installer.';
    end if;
    delete from ops.install_reservations where install_id = v_row.id;
    v_resources := ops.hold_install_resources(v_row.id, v_ids, v_days);
    update ops.installs
    set status = 'form_sent', resources = v_resources, updated_at = now()
    where id = v_row.id;
    perform ops.sync_install_prep(v_row.id);
    perform ops.sync_install_work(v_row.id);
    return public.install_read(v_row.id);
  end if;
  if p_status = 'requested' and v_row.status <> 'requested' then
    raise exception 'app: Choose a status.';
  end if;
  update ops.installs set status = p_status, updated_at = now() where id = p_id;
  return public.install_read(p_id);
end;
$$;

create or replace function public.install_booking_clashes(p_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ops, svc, public
as $$
declare
  v_row ops.installs%rowtype;
  v_ids uuid[];
  v_days date[];
  v_hits text[];
begin
  if not (public.workspace_can('operations', 'view') or public.workspace_is_admin()) then
    raise exception 'app: You cannot see that install.';
  end if;
  select * into v_row from ops.installs where id = p_id;
  if v_row.id is null or v_row.start_on is null or v_row.end_on is null then
    return '[]'::jsonb;
  end if;
  v_ids := ops.install_resource_ids(v_row.resources);
  select coalesce(array_agg(day order by day), '{}') into v_days
  from generate_series(v_row.start_on, v_row.end_on, interval '1 day') listed(day)
  where extract(isodow from listed.day::date) < 6;
  select coalesce(array_agg(distinct hit order by hit), '{}') into v_hits
  from (
    select r.name || ' is on install ' || other.order_number as hit
    from ops.install_reservations ir
    join ops.installs other on other.id = ir.install_id
    join ops.resources r on r.id = ir.resource_id
    where ir.resource_id = any (v_ids)
      and ir.day = any (v_days)
      and other.id <> v_row.id
      and other.archived_at is null
      and other.status not in ('cancelled', 'requested', 'quoting')
    union all
    select r.name || ' has a service visit at ' || s.customer_name
    from svc.visit_assignees a
    join svc.visits v on v.id = a.visit_id
    join svc.sites s on s.id = v.site_id
    join ops.resources r on r.id = a.resource_id
    where to_regclass('svc.visits') is not null
      and a.resource_id = any (v_ids)
      and v.visit_on = any (v_days)
    union all
    select r.name || ' is away'
    from ops.unavailability u
    join ops.resources r on r.id = u.resource_id
    where u.resource_id = any (v_ids)
      and u.ends_on >= v_row.start_on
      and u.starts_on <= v_row.end_on
  ) listed;
  return to_jsonb(coalesce(v_hits, '{}'::text[]));
end;
$$;

create or replace function public.install_resource_choices()
returns jsonb
language plpgsql
stable
security definer
set search_path = ops, public
as $$
begin
  if not (public.workspace_can('operations', 'view') or public.workspace_is_admin()) then
    raise exception 'app: You cannot see install resources.';
  end if;
  return jsonb_build_object(
    'installers', coalesce((
      select jsonb_agg(jsonb_build_object('id', r.id, 'name', r.name) order by r.name)
      from ops.resources r
      where r.status = 'active' and r.resource_type in ('installer', 'helper', 'driver')
    ), '[]'::jsonb),
    'vans', coalesce((
      select jsonb_agg(jsonb_build_object('id', r.id, 'name', r.name) order by r.name)
      from ops.resources r
      where r.status = 'active' and r.resource_type = 'van'
    ), '[]'::jsonb)
  );
end;
$$;

create or replace function public.install_set_resources(p_id uuid, p_ids uuid[])
returns jsonb
language plpgsql
security definer
set search_path = ops, public
as $$
declare
  v_row ops.installs%rowtype;
  v_ids uuid[];
  v_people integer;
  v_vans integer;
  v_days date[];
  v_resources jsonb;
  v_quote ops.install_quotes%rowtype;
  v_total integer;
begin
  if ops.is_field_engineer() and not public.workspace_is_admin() then
    raise exception 'app: You cannot change that install.';
  end if;
  if not public.workspace_can('operations', 'edit') then
    raise exception 'app: You cannot change that install.';
  end if;
  select coalesce(array_agg(distinct requested.id), '{}') into v_ids
  from unnest(coalesce(p_ids, '{}'::uuid[])) requested(id)
  join ops.resources r on r.id = requested.id
  where r.status = 'active';
  select * into v_row from ops.installs where id = p_id for update;
  if v_row.id is null or v_row.status in ('cancelled', 'quoting') then
    raise exception 'app: That install was not found.';
  end if;
  select count(*) into v_people from ops.resources r
  where r.id = any (v_ids) and r.resource_type in ('installer', 'helper', 'driver');
  select count(*) into v_vans from ops.resources r
  where r.id = any (v_ids) and r.resource_type = 'van';
  if v_people < 1 then
    raise exception 'app: Choose an installer.';
  end if;
  v_resources := ops.resource_json(v_ids);
  update ops.installs set
    resources = v_resources,
    crew = v_people,
    van_count = greatest(v_vans, 1),
    van_size = coalesce((
      select case when r.name ilike '%crafter%' then 'crafter' else 'small' end
      from ops.resources r
      where r.id = any (v_ids) and r.resource_type = 'van'
      order by r.name
      limit 1
    ), van_size),
    updated_at = now()
  where id = v_row.id;
  if v_row.status <> 'requested' and v_row.start_on is not null then
    select * into v_quote from ops.install_quotes where id = v_row.quote_id;
    v_total := greatest(coalesce((v_quote.payload->>'totalDays')::integer, 1), 1);
    select coalesce(array_agg(day order by day), '{}') into v_days
    from ops.install_working_days(v_row.start_on, v_total, false) as day;
    delete from ops.install_reservations where install_id = v_row.id;
    perform ops.hold_install_resources(v_row.id, v_ids, v_days);
    perform ops.sync_install_work(v_row.id);
  end if;
  return public.install_read(p_id);
end;
$$;

create or replace function public.install_work_board(p_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ops, public
as $$
begin
  if auth.uid() is null then
    raise exception 'app: You need to be signed in.';
  end if;
  if not exists (select 1 from ops.installs where id = p_id) then
    raise exception 'app: That install was not found.';
  end if;
  if not (
    public.workspace_can('operations', 'view')
    or public.workspace_can('sales', 'view')
    or public.workspace_is_admin()
    or exists (
      select 1
      from ops.install_work_tasks t
      join ops.install_work_assignees a on a.task_id = t.id
      where t.install_id = p_id and a.profile_id = auth.uid()
    )
  ) then
    raise exception 'app: You cannot see that install.';
  end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object(
      'id', t.id,
      'kind', t.kind,
      'title', t.title,
      'status', t.status,
      'dueAt', t.due_at,
      'completedAt', t.completed_at,
      'wasLate', t.was_late,
      'orderNeeded', t.order_needed,
      'items', t.items,
      'assignees', coalesce((
        select jsonb_agg(jsonb_build_object('id', p.id, 'name', p.full_name) order by p.full_name)
        from ops.install_work_assignees a
        join public.profiles p on p.id = a.profile_id
        where a.task_id = t.id
      ), '[]'::jsonb)
    ) order by t.due_at, t.title)
    from ops.install_work_tasks t
    where t.install_id = p_id and t.status <> 'cancelled'
  ), '[]'::jsonb);
end;
$$;

create or replace function public.install_work_save(p_task uuid, p_done boolean, p_items jsonb, p_order_needed boolean)
returns jsonb
language plpgsql
security definer
set search_path = ops, public
as $$
declare
  v_task ops.install_work_tasks%rowtype;
  v_items jsonb;
begin
  if auth.uid() is null then
    raise exception 'app: You need to be signed in.';
  end if;
  select * into v_task from ops.install_work_tasks where id = p_task for update;
  if v_task.id is null or v_task.status = 'cancelled' then
    raise exception 'app: That task was not found.';
  end if;
  if not (
    public.workspace_can('operations', 'edit')
    or public.workspace_is_admin()
    or exists (select 1 from ops.install_work_assignees a where a.task_id = v_task.id and a.profile_id = auth.uid())
  ) then
    raise exception 'app: You cannot change that task.';
  end if;
  select coalesce(jsonb_agg(
    jsonb_build_object(
      'key', item->>'key',
      'label', item->>'label',
      'done', coalesce((
        select incoming->>'done' = 'true'
        from jsonb_array_elements(coalesce(p_items, '[]'::jsonb)) incoming
        where incoming->>'key' = item->>'key'
        limit 1
      ), false)
    )
  ), '[]'::jsonb)
  into v_items
  from jsonb_array_elements(coalesce(v_task.items, '[]'::jsonb)) item;
  update ops.install_work_tasks set
    items = case when jsonb_array_length(v_items) = 0 then items else v_items end,
    order_needed = coalesce(p_order_needed, false),
    status = case when coalesce(p_done, false) then 'done' else status end,
    completed_at = case
      when coalesce(p_done, false) and status <> 'done' then now()
      else completed_at
    end,
    completed_by = case
      when coalesce(p_done, false) and status <> 'done' then auth.uid()
      else completed_by
    end,
    was_late = case
      when coalesce(p_done, false) and status <> 'done' then now() > due_at
      else was_late
    end,
    updated_at = now()
  where id = v_task.id;
  if coalesce(p_order_needed, false) and not v_task.order_needed then
    perform ops.notify_install_staff(v_task.install_id, 'Order needed', v_task.title);
  end if;
  if v_task.kind = 'qc' and coalesce(p_done, false) and v_task.status <> 'done' then
    update ops.installs
    set status = 'qc', updated_at = now()
    where id = v_task.install_id and status in ('form_sent', 'form_done');
  end if;
  return public.install_work_board(v_task.install_id);
end;
$$;

create or replace function public.install_ops_list()
returns jsonb
language plpgsql
stable
security definer
set search_path = ops, public
as $$
begin
  if ops.is_field_engineer() and not public.workspace_is_admin() then
    raise exception 'app: You cannot see installs.';
  end if;
  if not (public.workspace_can('operations', 'view') or public.workspace_is_admin()) then
    raise exception 'app: You cannot see installs.';
  end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object(
      'id', i.id,
      'customerName', i.customer_name,
      'orderNumber', i.order_number,
      'startOn', i.start_on,
      'endOn', i.end_on,
      'lengthDays', case
        when i.start_on is null or i.end_on is null then null
        else (
          select count(*)::int
          from generate_series(i.start_on, i.end_on, interval '1 day') d
          where extract(isodow from d::date) < 6
        )
      end,
      'status', i.status,
      'installers', coalesce((
        select jsonb_agg(r.name order by r.name)
        from jsonb_array_elements(case when jsonb_typeof(i.resources) = 'array' then i.resources else '[]'::jsonb end) item
        join ops.resources r on r.id = (item->>'id')::uuid
        where coalesce(item->>'id', '') ~* '^[0-9a-f-]{36}$'
          and r.resource_type in ('installer', 'helper', 'driver')
      ), '[]'::jsonb),
      'vehicles', coalesce((
        select jsonb_agg(r.name order by r.name)
        from jsonb_array_elements(case when jsonb_typeof(i.resources) = 'array' then i.resources else '[]'::jsonb end) item
        join ops.resources r on r.id = (item->>'id')::uuid
        where coalesce(item->>'id', '') ~* '^[0-9a-f-]{36}$'
          and r.resource_type = 'van'
      ), '[]'::jsonb),
      'repName', (select full_name from public.profiles where id = i.booking_rep_id)
    ) order by i.start_on nulls last, i.order_number)
    from ops.installs i
    where i.archived_at is null and i.status <> 'quoting'
  ), '[]'::jsonb);
end;
$$;

revoke all on function public.install_set_status(uuid, text) from public, anon;
revoke all on function public.install_booking_clashes(uuid) from public, anon;
revoke all on function public.install_resource_choices() from public, anon;
revoke all on function public.install_set_resources(uuid, uuid[]) from public, anon;
revoke all on function public.install_work_board(uuid) from public, anon;
revoke all on function public.install_work_save(uuid, boolean, jsonb, boolean) from public, anon;
revoke all on function public.install_ops_list() from public, anon;
grant execute on function public.install_set_status(uuid, text) to authenticated, service_role;
grant execute on function public.install_booking_clashes(uuid) to authenticated, service_role;
grant execute on function public.install_resource_choices() to authenticated, service_role;
grant execute on function public.install_set_resources(uuid, uuid[]) to authenticated, service_role;
grant execute on function public.install_work_board(uuid) to authenticated, service_role;
grant execute on function public.install_work_save(uuid, boolean, jsonb, boolean) to authenticated, service_role;
grant execute on function public.install_ops_list() to authenticated, service_role;
