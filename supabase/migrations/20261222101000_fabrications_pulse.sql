-- Fabrications Pulse Phase 1: Jordan Metalwork quotes, jobs, WIP, and shared availability.
-- Depends on 20261222100000_fabrications_resource_type.sql.
-- Rollback: supabase/rollbacks/20261222101000_fabrications_pulse_down.sql
-- New file only. Apply on TEST jqdhkrlopmgbwbjebgxy. Do not apply to production.

insert into core.pulses (id, name, status)
values ('fabrications', 'Fabrications', 'active')
on conflict (id) do update set name = excluded.name, status = excluded.status;

alter table public.pulse_grants drop constraint if exists pulse_grants_module_id_check;
alter table public.pulse_grants
  add constraint pulse_grants_module_id_check
  check (module_id in ('people', 'service', 'supply', 'operations', 'sales', 'finance', 'logistics', 'policies', 'fabrications'));

alter table public.module_access drop constraint if exists module_access_module_id_check;
alter table public.module_access
  add constraint module_access_module_id_check
  check (module_id in ('people', 'service', 'supply', 'operations', 'sales', 'finance', 'logistics', 'policies', 'fabrications'));

alter table public.workspace_team_access drop constraint if exists workspace_team_access_module_id_check;
alter table public.workspace_team_access
  add constraint workspace_team_access_module_id_check
  check (module_id in ('people', 'service', 'supply', 'operations', 'sales', 'finance', 'logistics', 'policies', 'fabrications'));

insert into public.module_access (profile_id, module_id, enabled, access_level)
select p.id, 'fabrications', false, 'none'
from public.profiles p
on conflict (profile_id, module_id) do nothing;

insert into public.pulse_grants (profile_id, module_id, level, source)
select p.id, 'fabrications', 'none', 'direct'
from public.profiles p
on conflict (profile_id, module_id) do nothing;

create or replace function private.replace_pulse_grants(p_profile uuid, p_grants jsonb)
returns void
language plpgsql
security definer
set search_path = public, pg_catalog
as $$
declare
  v_module text;
  v_level text;
  v_modules text[] := array['people', 'service', 'supply', 'operations', 'sales', 'finance', 'logistics', 'fabrications'];
begin
  if p_profile is null then
    return;
  end if;
  foreach v_module in array v_modules loop
    v_level := private.normalised_name(coalesce(p_grants ->> v_module, 'none'));
    if v_level = 'admin' then
      v_level := 'edit';
    end if;
    if v_level not in ('none', 'view', 'edit') then
      v_level := 'none';
    end if;
    insert into public.pulse_grants (profile_id, module_id, level, source)
    values (p_profile, v_module, v_level, 'direct')
    on conflict (profile_id, module_id) do update
      set level = excluded.level, source = 'direct', updated_at = now();
    insert into public.module_access (profile_id, module_id, enabled, access_level)
    values (p_profile, v_module, v_level <> 'none', v_level)
    on conflict (profile_id, module_id) do update
      set enabled = excluded.enabled, access_level = excluded.access_level;
  end loop;
end;
$$;

revoke all on function private.replace_pulse_grants(uuid, jsonb) from public, anon, authenticated;

create or replace function public.effective_access(p_profile uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_role text;
  v_legacy text;
  v_pulse text;
  v_level text;
  v_source text;
  v_rows jsonb := '[]'::jsonb;
  v_modules text[] := array['people', 'service', 'supply', 'operations', 'sales', 'finance', 'logistics', 'fabrications'];
begin
  select workspace_role, role into v_role, v_legacy
  from public.profiles
  where id = p_profile and deleted_at is null;

  foreach v_pulse in array v_modules loop
    v_level := coalesce(public.workspace_level(p_profile, v_pulse), 'none');
    if v_role = 'owner' then
      v_source := 'Owner';
    elsif v_role = 'admin' or v_legacy = 'admin' then
      v_source := 'Admin';
    elsif v_level = 'none' then
      v_source := 'None';
    else
      v_source := 'Direct';
    end if;
    v_rows := v_rows || jsonb_build_array(jsonb_build_object('pulse', v_pulse, 'level', v_level, 'source', v_source));
  end loop;
  return v_rows;
end;
$$;

create or replace function public.workspace_member(p_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_row public.profiles%rowtype;
  v_pulses text[] := array['people', 'service', 'supply', 'operations', 'sales', 'finance', 'logistics', 'fabrications'];
begin
  if not public.workspace_is_admin() then
    raise exception 'app: Only a workspace owner or admin can open this.';
  end if;
  select * into v_row from public.profiles where id = p_id and deleted_at is null;
  if v_row.id is null then
    raise exception 'app: That person was not found.';
  end if;
  return jsonb_build_object(
    'id', v_row.id,
    'email', v_row.email,
    'first_name', v_row.first_name,
    'last_name', v_row.last_name,
    'full_name', v_row.full_name,
    'workspace_role', v_row.workspace_role,
    'manager_id', v_row.manager_id,
    'access_mode', v_row.access_mode,
    'team_member_type', v_row.team_member_type,
    'is_active', v_row.is_active,
    'last_sign_in_at', v_row.last_sign_in_at,
    'two_step', exists (
      select 1 from auth.mfa_factors f
      where f.user_id = v_row.id and f.status = 'verified'
    ),
    'teams', coalesce((
      select jsonb_agg(jsonb_build_object('id', t.id, 'name', t.name) order by t.name)
      from public.workspace_team_members m
      join public.workspace_teams t on t.id = m.team_id
      where m.profile_id = v_row.id
    ), '[]'::jsonb),
    'access', (
      select jsonb_agg(public.workspace_access_row(v_row.id, pulse) order by pulse)
      from unnest(v_pulses) as pulse
    )
  );
end;
$$;

create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = core, public
as $$
declare
  cleaned_email text := lower(trim(coalesce(new.email, '')));
  assigned_role text := 'staff';
  granted boolean := false;
  people_on boolean := false;
  v_guest boolean := false;
  v_first text := nullif(btrim(coalesce(new.raw_user_meta_data->>'first_name', '')), '');
  v_last text := nullif(btrim(coalesce(new.raw_user_meta_data->>'last_name', '')), '');
  display_name text := nullif(btrim(coalesce(new.raw_user_meta_data->>'full_name', '')), '');
  grant_row public.access_grants%rowtype;
  v_has_grant boolean := false;
begin
  if v_first is null and display_name is not null then
    if position(' ' in display_name) = 0 then
      v_first := display_name;
    else
      v_first := btrim(split_part(display_name, ' ', 1));
      v_last := coalesce(v_last, btrim(substring(display_name from position(' ' in display_name) + 1)));
    end if;
  end if;

  if cleaned_email = 'alex.ives@jordanfitness.com' then
    assigned_role := 'admin';
    granted := true;
    people_on := true;
    v_first := coalesce(v_first, 'Alex');
    v_last := coalesce(v_last, 'Ives');
  elsif exists (
    select 1 from core.invitations i
    where lower(i.email) = cleaned_email
      and i.kind = 'guest'
      and i.revoked_at is null
      and i.expires_at > now()
      and (i.ends_on is null or i.ends_on >= current_date)
  ) then
    granted := true;
    v_guest := true;
  elsif cleaned_email ~ '^[^@[:space:]]+@jordanfitness\.com$' then
    select * into grant_row from public.access_grants where email = cleaned_email;
    if found then
      v_has_grant := true;
      assigned_role := grant_row.role;
      granted := true;
      people_on := grant_row.people_enabled;
      v_first := coalesce(v_first, nullif(grant_row.first_name, ''));
      v_last := coalesce(v_last, nullif(grant_row.last_name, ''));
    end if;
  end if;

  insert into public.profiles (id, email, first_name, last_name, role, is_active, access_granted, last_sign_in_at)
  values (new.id, cleaned_email, coalesce(v_first, ''), coalesce(v_last, ''), assigned_role, true, granted, new.last_sign_in_at)
  on conflict (id) do nothing;

  if v_guest then
    update public.profiles set workspace_role = 'guest', access_granted = true where id = new.id;
    update core.invitations set accepted_at = now()
    where lower(email) = cleaned_email and kind = 'guest' and accepted_at is null;
  end if;

  perform private.seed_module_access(new.id, people_on);
  insert into public.module_access (profile_id, module_id, enabled, access_level)
  values (new.id, 'fabrications', false, 'none')
  on conflict (profile_id, module_id) do nothing;

  if v_has_grant then
    update public.profiles
    set team_member_type = coalesce(grant_row.team_member_type, 'not_field_engineer'),
        workspace_role = case when workspace_role in ('owner', 'admin') then workspace_role else 'member' end
    where id = new.id;
    if grant_row.pulse_grants is not null then
      perform private.replace_pulse_grants(new.id, grant_row.pulse_grants);
    end if;
    if coalesce(grant_row.team_member_type, 'not_field_engineer') = 'primary_field_engineer' then
      update public.profiles
      set crew_order = coalesce(crew_order, (
        select coalesce(max(other.crew_order), 0) + 1
        from public.profiles other
        where other.team_member_type = 'primary_field_engineer' and other.id <> new.id
      ))
      where id = new.id and crew_order is null;
    end if;
    if coalesce(grant_row.team_member_type, 'not_field_engineer') <> 'not_field_engineer' then
      perform ops.ensure_crew_resource(new.id);
    end if;
  elsif cleaned_email = 'alex.ives@jordanfitness.com' then
    perform private.replace_pulse_grants(new.id, jsonb_build_object(
      'people', 'edit', 'service', 'edit', 'supply', 'edit', 'operations', 'edit',
      'sales', 'edit', 'finance', 'edit', 'logistics', 'edit', 'fabrications', 'edit'
    ));
  end if;

  return new;
end;
$$;

do $$
declare
  r record;
begin
  for r in
    select conname
    from pg_constraint
    where conrelid = 'public.notifications'::regclass
      and contype = 'c'
      and pg_get_constraintdef(oid) ilike '%kind%'
  loop
    execute format('alter table public.notifications drop constraint %I', r.conname);
  end loop;
end
$$;

alter table public.notifications
  add constraint notifications_kind_check
  check (kind in ('proposal', 'auto_applied', 'decision', 'hr', 'radar', 'tender', 'fabrications'));

create schema if not exists fab;
revoke all on schema fab from public, anon;
grant usage on schema fab to authenticated, service_role;

create sequence if not exists fab.quote_number_seq;

create table if not exists fab.quotes (
  id uuid primary key default gen_random_uuid(),
  quote_number text not null unique,
  quoted_by uuid references public.profiles (id),
  quoted_by_name text not null default '',
  quoted_on date not null default current_date,
  customer_name text not null,
  customer_email text,
  po_number text,
  jordan_ref text,
  description text not null default '',
  promised_on date,
  priority text not null default 'normal' check (priority in ('low', 'normal', 'high', 'urgent')),
  notes text,
  category text not null check (category in ('fabrication', 'fabrication_coating', 'coating')),
  job_kind text not null default 'external' check (job_kind in ('external', 'internal')),
  status text not null default 'draft' check (status in ('draft', 'sent', 'approved', 'converted')),
  labour jsonb not null default '{}'::jsonb,
  materials jsonb not null default '[]'::jsonb,
  extras_not_allowed_for numeric(12,2) not null default 0,
  totals jsonb not null default '{}'::jsonb,
  pricing_strategy text not null default 'workbook-costings',
  sent_at timestamptz,
  approved_at timestamptz,
  approval_note text,
  converted_job_id uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists fab.jobs (
  id uuid primary key default gen_random_uuid(),
  quote_id uuid not null unique references fab.quotes (id),
  quote_number text not null,
  customer_name text not null,
  customer_email text,
  po_number text,
  jordan_ref text,
  description text not null default '',
  promised_on date,
  priority text not null default 'normal' check (priority in ('low', 'normal', 'high', 'urgent')),
  notes text,
  category text not null check (category in ('fabrication', 'fabrication_coating', 'coating')),
  job_kind text not null check (job_kind in ('external', 'internal')),
  stage text not null check (stage in ('approved', 'materials_ordered', 'fabrication', 'coating', 'handover_area', 'booked_in_or_collected')),
  assignee_resource_id uuid references ops.resources (id),
  snapshot jsonb not null,
  handover_confirmed_at timestamptz,
  handover_confirmed_by uuid references public.profiles (id),
  handover_confirmed_name text,
  ready_email_sent_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table fab.quotes
  drop constraint if exists fab_quotes_converted_job_fk;
alter table fab.quotes
  add constraint fab_quotes_converted_job_fk
  foreign key (converted_job_id) references fab.jobs (id);

create table if not exists fab.job_events (
  id uuid primary key default gen_random_uuid(),
  job_id uuid not null references fab.jobs (id) on delete cascade,
  from_stage text,
  to_stage text not null,
  note text,
  actor_id uuid references public.profiles (id),
  actor_name text,
  created_at timestamptz not null default now()
);

create table if not exists fab.job_notes (
  id uuid primary key default gen_random_uuid(),
  job_id uuid not null references fab.jobs (id) on delete cascade,
  body text not null,
  actor_id uuid references public.profiles (id),
  actor_name text,
  created_at timestamptz not null default now()
);

create table if not exists fab.pc_bookings (
  id uuid primary key default gen_random_uuid(),
  job_id uuid not null references fab.jobs (id) on delete cascade,
  resource_id uuid not null references ops.resources (id),
  starts_on date not null,
  ends_on date not null,
  status text not null default 'scheduled' check (status in ('scheduled', 'in_progress', 'done', 'cancelled')),
  priority text not null default 'normal' check (priority in ('low', 'normal', 'high', 'urgent')),
  created_at timestamptz not null default now(),
  check (ends_on >= starts_on)
);

create table if not exists fab.email_log (
  id uuid primary key default gen_random_uuid(),
  quote_id uuid references fab.quotes (id),
  job_id uuid references fab.jobs (id),
  kind text not null check (kind in ('quote', 'ready_to_collect')),
  recipient text not null,
  sender_id uuid references public.profiles (id),
  sender_name text,
  status text not null,
  detail text,
  created_at timestamptz not null default now()
);

create index if not exists fab_jobs_stage_idx on fab.jobs (stage, promised_on);
create index if not exists fab_pc_bookings_resource_idx on fab.pc_bookings (resource_id, starts_on, ends_on);
create index if not exists fab_quotes_status_idx on fab.quotes (status, quoted_on desc);

alter table fab.quotes enable row level security;
alter table fab.jobs enable row level security;
alter table fab.job_events enable row level security;
alter table fab.job_notes enable row level security;
alter table fab.pc_bookings enable row level security;
alter table fab.email_log enable row level security;

revoke all on all tables in schema fab from public, anon, authenticated;
grant select on all tables in schema fab to authenticated;
grant all on all tables in schema fab to service_role;
grant usage, select on sequence fab.quote_number_seq to authenticated, service_role;

create or replace function fab.can_use(p_need text)
returns boolean
language sql
stable
security invoker
set search_path = public
as $$
  select public.workspace_can('fabrications', p_need);
$$;

create policy fab_quotes_read on fab.quotes for select to authenticated using (fab.can_use('view'));
create policy fab_jobs_read on fab.jobs for select to authenticated using (fab.can_use('view'));
create policy fab_events_read on fab.job_events for select to authenticated using (fab.can_use('view'));
create policy fab_notes_read on fab.job_notes for select to authenticated using (fab.can_use('view'));
create policy fab_pc_read on fab.pc_bookings for select to authenticated using (fab.can_use('view'));
create policy fab_email_read on fab.email_log for select to authenticated using (fab.can_use('view'));

-- Link existing Jordan Metalwork fabricators without creating People Pulse duplicates.
do $$
declare
  emp record;
  v_resource uuid;
begin
  for emp in
    select e.id, e.full_name, e.profile_id, e.engineer_resource_id
    from hr.employees e
    where e.status = 'active'
      and (
        lower(btrim(e.full_name)) in ('adrian', 'steve')
        or lower(btrim(e.full_name)) like 'adrian %'
        or lower(btrim(e.full_name)) like 'steve %'
      )
      and (
        e.job_title is null
        or e.job_title ilike '%fabricat%'
        or e.department ilike '%metal%'
      )
  loop
    v_resource := emp.engineer_resource_id;
    if v_resource is null then
      select r.id into v_resource
      from ops.resources r
      where r.resource_type = 'fabricator'
        and lower(btrim(r.name)) = lower(btrim(emp.full_name))
      limit 1;
    end if;
    if v_resource is null then
      insert into ops.resources (resource_type, name, profile_id, has_licence, insured, status, notes)
      values ('fabricator', emp.full_name, emp.profile_id, false, false, 'active', 'Jordan Metalwork fabricator')
      returning id into v_resource;
    else
      update ops.resources
      set resource_type = 'fabricator',
          profile_id = coalesce(profile_id, emp.profile_id),
          status = 'active'
      where id = v_resource;
    end if;
    update hr.employees
    set engineer_resource_id = v_resource
    where id = emp.id
      and engineer_resource_id is distinct from v_resource;
  end loop;
end
$$;

create or replace function ops.person_day_conflicts(p_resource uuid, p_day date, p_except uuid default null)
returns table(kind text, label text, href text)
language sql
stable
set search_path = ops, svc, public, hr, fab
as $$
  select 'install'::text, i.order_number::text, ('/operations/installs/' || i.id)::text
  from ops.install_reservations ir
  join ops.installs i on i.id = ir.install_id
  where ir.resource_id = p_resource
    and ir.day = p_day
    and i.status <> 'cancelled'
    and i.archived_at is null
  union all
  select 'install'::text,
    coalesce(j.cin7_order_number, j.cin7_number, 'Install')::text,
    ('/operations/jobs/' || j.id)::text
  from ops.reservations rv
  join ops.install_jobs j on j.id = rv.job_id
  where rv.resource_id = p_resource
    and rv.day = p_day
    and j.status::text <> 'lost_cancelled'
  union all
  select 'leave'::text, u.reason::text, null::text
  from ops.unavailability u
  where u.resource_id = p_resource
    and p_day between u.starts_on and u.ends_on
  union all
  select 'leave'::text, e.entry_type::text, null::text
  from public.calendar_entries e
  join ops.resources r on r.profile_id = e.profile_id
  where r.id = p_resource
    and e.request_status = 'confirmed'
    and e.entry_type in ('annual_leave', 'sick', 'other_absence')
    and p_day between e.starts_on and e.ends_on
  union all
  select 'leave'::text, e.entry_type::text, null::text
  from public.calendar_entries e
  join hr.employees emp on emp.profile_id = e.profile_id
  join ops.resources r on r.id = p_resource
  where emp.engineer_resource_id = p_resource
    and r.profile_id is distinct from e.profile_id
    and e.request_status = 'confirmed'
    and e.entry_type in ('annual_leave', 'sick', 'other_absence')
    and p_day between e.starts_on and e.ends_on
  union all
  select 'leave'::text, lr.kind::text, null::text
  from hr.leave_requests lr
  join hr.employees emp on emp.id = lr.employee_id
  where emp.engineer_resource_id = p_resource
    and lr.status = 'approved'
    and p_day between lr.starts_on and lr.ends_on
  union all
  select 'leave'::text, 'sick'::text, null::text
  from hr.sickness s
  join hr.employees emp on emp.id = s.employee_id
  where emp.engineer_resource_id = p_resource
    and s.status in ('open', 'returned')
    and p_day between s.starts_on and coalesce(s.ends_on, current_date)
  union all
  select 'service'::text, s.customer_name::text, ('/service/visits/' || v.id)::text
  from svc.visit_assignees a
  join svc.visits v on v.id = a.visit_id
  join svc.sites s on s.id = v.site_id
  where a.resource_id = p_resource
    and v.visit_on = p_day
    and v.id is distinct from p_except
  union all
  select 'powder_coating'::text, j.quote_number::text, ('/fabrications/jobs/' || j.id)::text
  from fab.pc_bookings b
  join fab.jobs j on j.id = b.job_id
  where b.resource_id = p_resource
    and p_day between b.starts_on and b.ends_on
    and b.status in ('scheduled', 'in_progress')
    and b.id is distinct from p_except;
$$;

create or replace function svc.block_message(p_resource uuid, p_day date, p_except uuid)
returns text
language plpgsql
stable
set search_path = ops, public
as $$
declare
  v_kind text;
  v_label text;
begin
  select c.kind, c.label into v_kind, v_label
  from ops.person_day_conflicts(p_resource, p_day, p_except) c
  where c.kind in ('install', 'leave', 'powder_coating')
  limit 1;
  if v_kind is null then
    return null;
  end if;
  if v_kind = 'install' then
    return format('That person is on an install that day (%s).', coalesce(v_label, 'Install'));
  end if;
  if v_kind = 'powder_coating' then
    return format('That person is on powder coating that day (%s).', coalesce(v_label, 'Powder coating'));
  end if;
  return 'That person is away that day.';
end;
$$;

create or replace function ops.pick_install_resources(p_days date[], p_installers integer, p_drivers integer, p_van_size text, p_van_count integer, p_climber boolean)
returns uuid[]
language plpgsql
stable
set search_path = ops, public
as $$
declare
  v_chosen uuid[] := '{}';
  v_id uuid;
  v_need_installers integer := p_installers;
  v_need_drivers integer := p_drivers;
  v_van_count integer := 0;
begin
  if p_climber then
    select id into v_id
    from ops.resources
    where resource_type = 'climber'
      and status = 'active'
      and ops.resource_free_for_days(id, p_days)
    order by name
    limit 1;
    if v_id is null then
      return null;
    end if;
    v_chosen := v_chosen || v_id;
  end if;

  for v_id in
    select id
    from ops.resources
    where resource_type = 'van'
      and status = 'active'
      and (
        (p_van_size = 'crafter' and name ilike '%crafter%')
        or (p_van_size = 'small' and name not ilike '%crafter%')
      )
      and ops.resource_free_for_days(id, p_days)
    order by name
    limit p_van_count
  loop
    v_chosen := v_chosen || v_id;
    v_van_count := v_van_count + 1;
  end loop;
  if v_van_count < p_van_count then
    return null;
  end if;

  for v_id in
    select id
    from ops.resources
    where resource_type = 'installer'
      and status = 'active'
      and has_licence = false
      and ops.resource_free_for_days(id, p_days)
    order by name
  loop
    exit when v_need_installers <= 0;
    v_chosen := v_chosen || v_id;
    v_need_installers := v_need_installers - 1;
  end loop;

  for v_id in
    select id
    from ops.resources
    where status = 'active'
      and resource_type <> 'fabricator'
      and not (id = any(v_chosen))
      and ops.resource_free_for_days(id, p_days)
      and (
        (resource_type = 'installer' and has_licence)
        or (resource_type <> 'installer' and resource_type <> 'van' and resource_type <> 'fabricator' and has_licence and insured)
      )
    order by case when resource_type = 'installer' then 0 else 1 end, name
  loop
    exit when v_need_installers <= 0 and v_need_drivers <= 0;
    if v_need_installers > 0 then
      v_chosen := v_chosen || v_id;
      v_need_installers := v_need_installers - 1;
      v_need_drivers := greatest(0, v_need_drivers - 1);
    elsif v_need_drivers > 0 then
      v_chosen := v_chosen || v_id;
      v_need_drivers := v_need_drivers - 1;
    end if;
  end loop;

  if v_need_installers > 0 or v_need_drivers > 0 then
    return null;
  end if;
  return v_chosen;
end;
$$;

create or replace function ops.assignment_problem(p_installers integer, p_drivers integer, p_van_size text, p_van_count integer, p_climber boolean, p_ids uuid[], p_day date, p_ignore_job uuid)
returns text
language plpgsql
stable
security definer
set search_path = ops, public
as $$
declare
  v_found integer;
  v_installers integer;
  v_drivers integer;
  v_vans integer;
  v_climbers integer;
begin
  if p_ids is null or cardinality(p_ids) = 0 then
    return 'No resources were selected.';
  end if;
  if (select count(distinct id) from unnest(p_ids) as picked(id)) <> cardinality(p_ids) then
    return 'A resource was listed twice.';
  end if;

  select count(*) into v_found
  from ops.resources r
  join unnest(p_ids) as picked(id) on picked.id = r.id
  where r.status = 'active'
    and r.resource_type <> 'fabricator'
    and (
      r.resource_type = 'installer'
      or (r.resource_type = 'climber' and p_climber)
      or (
        r.resource_type = 'van'
        and case when r.name ilike '%crafter%' then 'crafter' else 'small' end = p_van_size
      )
      or (r.resource_type <> 'installer' and r.resource_type <> 'fabricator' and r.has_licence and r.insured)
    )
    and not exists (
      select 1 from ops.unavailability u
      where u.resource_id = r.id and p_day between u.starts_on and u.ends_on
    )
    and not exists (
      select 1 from ops.reservations rv
      where rv.resource_id = r.id
        and rv.day = p_day
        and (p_ignore_job is null or rv.job_id <> p_ignore_job)
    );

  if v_found <> cardinality(p_ids) then
    return 'A selected resource is unavailable or cannot fill this job.';
  end if;

  select
    count(*) filter (where r.resource_type = 'installer'),
    count(*) filter (
      where (r.resource_type = 'installer' and r.has_licence)
         or (r.resource_type <> 'fabricator' and r.has_licence and r.insured)
    ),
    count(*) filter (
      where r.resource_type = 'van'
        and case when r.name ilike '%crafter%' then 'crafter' else 'small' end = p_van_size
    ),
    count(*) filter (where r.resource_type = 'climber')
  into v_installers, v_drivers, v_vans, v_climbers
  from ops.resources r
  join unnest(p_ids) as picked(id) on picked.id = r.id;

  if v_installers <> p_installers then
    return 'Installer count does not match the job.';
  end if;
  if v_drivers < p_drivers then
    return 'A licensed driver is missing.';
  end if;
  if v_vans <> p_van_count then
    return 'Van count does not match the job.';
  end if;
  if v_climbers <> (case when p_climber then 1 else 0 end) then
    return 'Stair climber does not match the job.';
  end if;
  return null;
end;
$$;

create or replace function public.install_booking_clashes(p_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ops, svc, public, fab
as $$
declare
  v_row ops.installs%rowtype;
  v_ids uuid[];
  v_days date[];
  v_hits text[];
begin
  if ops.is_field_engineer() and not public.workspace_is_admin() then
    raise exception 'app: You cannot see that install.';
  end if;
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
    union all
    select r.name || ' is on powder coating ' || j.quote_number
    from fab.pc_bookings b
    join fab.jobs j on j.id = b.job_id
    join ops.resources r on r.id = b.resource_id
    where b.resource_id = any (v_ids)
      and b.status in ('scheduled', 'in_progress')
      and b.starts_on <= v_row.end_on
      and b.ends_on >= v_row.start_on
  ) listed;
  return to_jsonb(coalesce(v_hits, '{}'::text[]));
end;
$$;

create or replace function public.ops_schedule(p_from date, p_to date)
returns jsonb
language plpgsql
stable
security definer
set search_path = ops, public, fab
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

  if to_regclass('fab.pc_bookings') is not null then
    v_events := v_events || coalesce((
      select jsonb_agg(jsonb_build_object(
        'rowKind', 'engineer', 'rowId', b.resource_id, 'day', d::date,
        'kind', 'job', 'label', 'PC ' || j.quote_number, 'href', '/fabrications/jobs/' || j.id,
        'startsAt', null, 'endsAt', null, 'durationMinutes', null, 'eventKey', 'pc:' || b.id
      ))
      from fab.pc_bookings b
      join fab.jobs j on j.id = b.job_id
      cross join lateral generate_series(greatest(b.starts_on, p_from), least(b.ends_on, p_to), interval '1 day') d
      where b.status in ('scheduled', 'in_progress')
        and b.ends_on >= p_from and b.starts_on <= p_to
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

create or replace function fab.next_quote_number()
returns text
language plpgsql
security definer
set search_path = fab, public
as $$
declare
  v_next bigint;
begin
  v_next := nextval('fab.quote_number_seq');
  return 'JFQ-' || lpad(v_next::text, 4, '0');
end;
$$;

create or replace function public.fab_board()
returns jsonb
language plpgsql
stable
security definer
set search_path = fab, ops, public
as $$
begin
  if not fab.can_use('view') then
    raise exception 'app: You cannot open Fabrications.';
  end if;
  return jsonb_build_object(
    'quotes', coalesce((select jsonb_agg(to_jsonb(q) order by q.quoted_on desc, q.quote_number desc) from fab.quotes q), '[]'::jsonb),
    'jobs', coalesce((select jsonb_agg(to_jsonb(j) order by j.promised_on nulls last, j.quote_number) from fab.jobs j), '[]'::jsonb),
    'resources', coalesce((
      select jsonb_agg(jsonb_build_object('id', r.id, 'name', r.name, 'resourceType', r.resource_type) order by r.name)
      from ops.resources r
      where r.status = 'active'
        and (
          r.resource_type = 'fabricator'
          or lower(r.name) in ('lewis beale', 'christian brown', 'lewis', 'christian')
        )
    ), '[]'::jsonb)
  );
end;
$$;

create or replace function public.fab_save_quote(p_quote jsonb)
returns jsonb
language plpgsql
security definer
set search_path = fab, public
as $$
declare
  v_id uuid;
  v_row fab.quotes%rowtype;
  v_number text;
begin
  if not fab.can_use('edit') then
    raise exception 'app: You cannot edit Fabrications.';
  end if;
  v_id := nullif(p_quote->>'id', '')::uuid;
  if v_id is null then
    v_number := fab.next_quote_number();
    insert into fab.quotes (
      quote_number, quoted_by, quoted_by_name, quoted_on, customer_name, customer_email,
      po_number, jordan_ref, description, promised_on, priority, notes, category, job_kind,
      labour, materials, extras_not_allowed_for, totals, pricing_strategy
    ) values (
      v_number, auth.uid(), coalesce(p_quote->>'quotedByName', ''), coalesce((p_quote->>'quotedOn')::date, current_date),
      coalesce(p_quote->>'customerName', ''), nullif(p_quote->>'customerEmail', ''),
      nullif(p_quote->>'poNumber', ''), nullif(p_quote->>'jordanRef', ''), coalesce(p_quote->>'description', ''),
      nullif(p_quote->>'promisedOn', '')::date, coalesce(p_quote->>'priority', 'normal'), nullif(p_quote->>'notes', ''),
      coalesce(p_quote->>'category', 'fabrication'), coalesce(p_quote->>'jobKind', 'external'),
      coalesce(p_quote->'labour', '{}'::jsonb), coalesce(p_quote->'materials', '[]'::jsonb),
      coalesce((p_quote->>'extrasNotAllowedFor')::numeric, 0), coalesce(p_quote->'totals', '{}'::jsonb),
      coalesce(p_quote->>'pricingStrategy', 'workbook-costings')
    ) returning * into v_row;
  else
    update fab.quotes set
      quoted_by_name = coalesce(p_quote->>'quotedByName', quoted_by_name),
      quoted_on = coalesce((p_quote->>'quotedOn')::date, quoted_on),
      customer_name = coalesce(p_quote->>'customerName', customer_name),
      customer_email = nullif(p_quote->>'customerEmail', ''),
      po_number = nullif(p_quote->>'poNumber', ''),
      jordan_ref = nullif(p_quote->>'jordanRef', ''),
      description = coalesce(p_quote->>'description', description),
      promised_on = nullif(p_quote->>'promisedOn', '')::date,
      priority = coalesce(p_quote->>'priority', priority),
      notes = nullif(p_quote->>'notes', ''),
      category = coalesce(p_quote->>'category', category),
      job_kind = coalesce(p_quote->>'jobKind', job_kind),
      labour = coalesce(p_quote->'labour', labour),
      materials = coalesce(p_quote->'materials', materials),
      extras_not_allowed_for = coalesce((p_quote->>'extrasNotAllowedFor')::numeric, extras_not_allowed_for),
      totals = coalesce(p_quote->'totals', totals),
      pricing_strategy = coalesce(p_quote->>'pricingStrategy', pricing_strategy),
      updated_at = now()
    where id = v_id and status in ('draft', 'sent')
    returning * into v_row;
    if v_row.id is null then
      raise exception 'app: That quote cannot be edited.';
    end if;
  end if;
  return to_jsonb(v_row);
end;
$$;

create or replace function public.fab_mark_quote_sent(p_id uuid, p_recipient text, p_status text, p_detail text)
returns void
language plpgsql
security definer
set search_path = fab, public
as $$
begin
  if not fab.can_use('edit') then
    raise exception 'app: You cannot edit Fabrications.';
  end if;
  update fab.quotes set status = case when status = 'draft' then 'sent' else status end, sent_at = now(), updated_at = now()
  where id = p_id;
  insert into fab.email_log (quote_id, kind, recipient, sender_id, status, detail)
  values (p_id, 'quote', p_recipient, auth.uid(), p_status, p_detail);
end;
$$;

create or replace function public.fab_approve_quote(p_id uuid, p_po text, p_note text, p_promised date)
returns jsonb
language plpgsql
security definer
set search_path = fab, public
as $$
declare
  v_row fab.quotes%rowtype;
begin
  if not fab.can_use('edit') then
    raise exception 'app: You cannot edit Fabrications.';
  end if;
  update fab.quotes set
    status = 'approved',
    po_number = coalesce(nullif(p_po, ''), po_number),
    approval_note = nullif(p_note, ''),
    promised_on = coalesce(p_promised, promised_on),
    approved_at = now(),
    updated_at = now()
  where id = p_id and status in ('draft', 'sent', 'approved')
  returning * into v_row;
  if v_row.id is null then
    raise exception 'app: That quote cannot be approved.';
  end if;
  return to_jsonb(v_row);
end;
$$;

create or replace function public.fab_convert_quote(p_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = fab, public
as $$
declare
  v_quote fab.quotes%rowtype;
  v_job fab.jobs%rowtype;
  v_stage text;
begin
  if not fab.can_use('edit') then
    raise exception 'app: You cannot edit Fabrications.';
  end if;
  select * into v_quote from fab.quotes where id = p_id;
  if v_quote.id is null then
    raise exception 'app: That quote was not found.';
  end if;
  if v_quote.converted_job_id is not null then
    select * into v_job from fab.jobs where id = v_quote.converted_job_id;
    return to_jsonb(v_job);
  end if;
  if v_quote.status <> 'approved' then
    raise exception 'app: Approve the quote before converting it.';
  end if;
  v_stage := case when v_quote.category = 'coating' then 'coating' else 'fabrication' end;
  insert into fab.jobs (
    quote_id, quote_number, customer_name, customer_email, po_number, jordan_ref, description,
    promised_on, priority, notes, category, job_kind, stage, snapshot
  ) values (
    v_quote.id, v_quote.quote_number, v_quote.customer_name, v_quote.customer_email, v_quote.po_number, v_quote.jordan_ref,
    v_quote.description, v_quote.promised_on, v_quote.priority, v_quote.notes, v_quote.category, v_quote.job_kind,
    'approved', to_jsonb(v_quote)
  ) returning * into v_job;
  insert into fab.job_events (job_id, from_stage, to_stage, note, actor_id)
  values (v_job.id, null, 'approved', 'Converted from quote', auth.uid());
  update fab.jobs set stage = 'materials_ordered', updated_at = now() where id = v_job.id;
  insert into fab.job_events (job_id, from_stage, to_stage, note, actor_id)
  values (v_job.id, 'approved', 'materials_ordered', null, auth.uid());
  update fab.jobs set stage = v_stage, updated_at = now() where id = v_job.id returning * into v_job;
  insert into fab.job_events (job_id, from_stage, to_stage, note, actor_id)
  values (v_job.id, 'materials_ordered', v_stage, null, auth.uid());
  update fab.quotes set status = 'converted', converted_job_id = v_job.id, updated_at = now() where id = v_quote.id;
  return to_jsonb(v_job);
end;
$$;

create or replace function public.fab_assign_job(p_job uuid, p_resource uuid)
returns jsonb
language plpgsql
security definer
set search_path = fab, ops, public
as $$
declare
  v_job fab.jobs%rowtype;
  v_type text;
begin
  if not fab.can_use('edit') then
    raise exception 'app: You cannot edit Fabrications.';
  end if;
  select * into v_job from fab.jobs where id = p_job;
  if v_job.id is null then
    raise exception 'app: That job was not found.';
  end if;
  select resource_type::text into v_type from ops.resources where id = p_resource and status = 'active';
  if v_job.stage = 'fabrication' and v_type is distinct from 'fabricator' then
    raise exception 'app: Assign a fabricator.';
  end if;
  if v_job.stage = 'coating' and v_type is distinct from 'installer' then
    raise exception 'app: Assign Lewis or Christian.';
  end if;
  update fab.jobs set assignee_resource_id = p_resource, updated_at = now() where id = p_job returning * into v_job;
  if v_job.stage = 'coating' then
    update fab.pc_bookings
    set status = 'cancelled'
    where job_id = p_job
      and status in ('scheduled', 'in_progress');
    insert into fab.pc_bookings (job_id, resource_id, starts_on, ends_on, status, priority)
    values (v_job.id, p_resource, coalesce(v_job.promised_on, current_date), coalesce(v_job.promised_on, current_date), 'scheduled', v_job.priority);
  end if;
  return to_jsonb(v_job);
end;
$$;

create or replace function public.fab_move_job(p_job uuid, p_stage text, p_note text, p_handover boolean)
returns jsonb
language plpgsql
security definer
set search_path = fab, ops, public
as $$
declare
  v_job fab.jobs%rowtype;
  v_from text;
  v_assignee_type text;
begin
  if not fab.can_use('edit') then
    raise exception 'app: You cannot edit Fabrications.';
  end if;
  select * into v_job from fab.jobs where id = p_job;
  if v_job.id is null then
    raise exception 'app: That job was not found.';
  end if;
  if p_stage = 'handover_area' and coalesce(p_handover, false) is not true then
    raise exception 'app: Confirm the item is in the powder coating handover area.';
  end if;
  v_from := v_job.stage;
  if p_stage = 'coating' and v_job.assignee_resource_id is not null then
    select resource_type::text into v_assignee_type
    from ops.resources
    where id = v_job.assignee_resource_id;
    if v_assignee_type = 'fabricator' then
      update fab.jobs set assignee_resource_id = null where id = p_job;
    end if;
  end if;
  update fab.jobs set
    stage = p_stage,
    handover_confirmed_at = case when p_stage = 'handover_area' then now() else handover_confirmed_at end,
    handover_confirmed_by = case when p_stage = 'handover_area' then auth.uid() else handover_confirmed_by end,
    updated_at = now()
  where id = p_job
  returning * into v_job;
  insert into fab.job_events (job_id, from_stage, to_stage, note, actor_id)
  values (p_job, v_from, p_stage, p_note, auth.uid());
  if p_stage = 'coating' and v_job.assignee_resource_id is not null then
    select resource_type::text into v_assignee_type
    from ops.resources
    where id = v_job.assignee_resource_id;
    if v_assignee_type is distinct from 'fabricator' then
      update fab.pc_bookings set status = 'in_progress' where job_id = p_job and status = 'scheduled';
    end if;
  end if;
  if p_stage in ('handover_area', 'booked_in_or_collected') then
    update fab.pc_bookings set status = 'done' where job_id = p_job and status in ('scheduled', 'in_progress');
  end if;
  if p_stage = 'handover_area' then
    insert into public.notifications (user_id, title, body, kind, link)
    select p.id,
      case when v_job.job_kind = 'internal' then 'Internal stock in handover' else 'Job in handover area' end,
      v_job.quote_number || ' · ' || v_job.customer_name,
      'fabrications',
      '/fabrications/jobs/' || v_job.id
    from public.profiles p
    where p.deleted_at is null
      and (
        lower(coalesce(p.full_name, '')) in ('ben coe', 'kelly')
        or lower(coalesce(p.full_name, '')) like 'ben coe%'
        or lower(coalesce(p.full_name, '')) like 'kelly %'
      );
  end if;
  return to_jsonb(v_job);
end;
$$;

create or replace function public.fab_add_note(p_job uuid, p_body text)
returns void
language plpgsql
security definer
set search_path = fab, public
as $$
begin
  if not fab.can_use('edit') then
    raise exception 'app: You cannot edit Fabrications.';
  end if;
  insert into fab.job_notes (job_id, body, actor_id) values (p_job, p_body, auth.uid());
end;
$$;

create or replace function public.fab_job_detail(p_job uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = fab, public
as $$
begin
  if not fab.can_use('view') then
    raise exception 'app: You cannot open Fabrications.';
  end if;
  return jsonb_build_object(
    'job', (select to_jsonb(j) from fab.jobs j where j.id = p_job),
    'events', coalesce((select jsonb_agg(to_jsonb(e) order by e.created_at) from fab.job_events e where e.job_id = p_job), '[]'::jsonb),
    'notes', coalesce((select jsonb_agg(to_jsonb(n) order by n.created_at) from fab.job_notes n where n.job_id = p_job), '[]'::jsonb),
    'bookings', coalesce((select jsonb_agg(to_jsonb(b) order by b.starts_on) from fab.pc_bookings b where b.job_id = p_job), '[]'::jsonb)
  );
end;
$$;

create or replace function public.fab_conflicts(p_resource uuid, p_day date)
returns jsonb
language plpgsql
stable
security definer
set search_path = ops, fab, public
as $$
begin
  if not fab.can_use('view') then
    raise exception 'app: You cannot open Fabrications.';
  end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object('kind', c.kind, 'label', c.label, 'href', c.href))
    from ops.person_day_conflicts(p_resource, p_day, null) c
  ), '[]'::jsonb);
end;
$$;

create or replace function public.fab_mark_ready_email(p_job uuid, p_recipient text, p_status text, p_detail text)
returns void
language plpgsql
security definer
set search_path = fab, public
as $$
begin
  if not fab.can_use('edit') then
    raise exception 'app: You cannot edit Fabrications.';
  end if;
  if exists (select 1 from fab.jobs where id = p_job and ready_email_sent_at is not null) then
    raise exception 'app: The ready-to-collect email was already sent.';
  end if;
  update fab.jobs set ready_email_sent_at = now(), updated_at = now() where id = p_job;
  insert into fab.email_log (job_id, kind, recipient, sender_id, status, detail)
  values (p_job, 'ready_to_collect', p_recipient, auth.uid(), p_status, p_detail);
end;
$$;

create or replace function svc.overlap_warning(p_visit uuid)
returns text
language sql
stable
set search_path = svc, ops, public, fab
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
  coating_people as (
    select string_agg(distinct r.name || ' on powder coating ' || j.quote_number, ', ' order by r.name || ' on powder coating ' || j.quote_number) as listed
    from mine
    join svc.visit_assignees mine_a on mine_a.visit_id = mine.id
    join fab.pc_bookings b on b.resource_id = mine_a.resource_id
    join fab.jobs j on j.id = b.job_id
    join ops.resources r on r.id = b.resource_id
    where b.status in ('scheduled', 'in_progress')
      and mine.visit_on between b.starts_on and b.ends_on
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
    when person_list.listed is null and vehicle_list.listed is null and install_list.listed is null and coating_list.listed is null then null
    else 'app: These times overlap with ' || concat_ws(', ', person_list.listed, install_list.listed, coating_list.listed, vehicle_list.listed) || '.'
  end
  from (select (select listed from people) as listed) person_list
  cross join (select (select listed from install_people) as listed) install_list
  cross join (select (select listed from coating_people) as listed) coating_list
  cross join (select (select listed from vehicles) as listed) vehicle_list;
$$;

revoke all on function svc.overlap_warning(uuid) from public, anon, authenticated;

revoke all on function fab.can_use(text) from public, anon;
grant execute on function fab.can_use(text) to authenticated, service_role;
revoke all on function fab.next_quote_number() from public, anon, authenticated;
grant execute on function fab.next_quote_number() to service_role;

revoke all on function public.fab_board() from public, anon;
revoke all on function public.fab_save_quote(jsonb) from public, anon;
revoke all on function public.fab_mark_quote_sent(uuid, text, text, text) from public, anon;
revoke all on function public.fab_approve_quote(uuid, text, text, date) from public, anon;
revoke all on function public.fab_convert_quote(uuid) from public, anon;
revoke all on function public.fab_assign_job(uuid, uuid) from public, anon;
revoke all on function public.fab_move_job(uuid, text, text, boolean) from public, anon;
revoke all on function public.fab_add_note(uuid, text) from public, anon;
revoke all on function public.fab_job_detail(uuid) from public, anon;
revoke all on function public.fab_conflicts(uuid, date) from public, anon;
revoke all on function public.fab_mark_ready_email(uuid, text, text, text) from public, anon;

grant execute on function public.fab_board() to authenticated, service_role;
grant execute on function public.fab_save_quote(jsonb) to authenticated, service_role;
grant execute on function public.fab_mark_quote_sent(uuid, text, text, text) to authenticated, service_role;
grant execute on function public.fab_approve_quote(uuid, text, text, date) to authenticated, service_role;
grant execute on function public.fab_convert_quote(uuid) to authenticated, service_role;
grant execute on function public.fab_assign_job(uuid, uuid) to authenticated, service_role;
grant execute on function public.fab_move_job(uuid, text, text, boolean) to authenticated, service_role;
grant execute on function public.fab_add_note(uuid, text) to authenticated, service_role;
grant execute on function public.fab_job_detail(uuid) to authenticated, service_role;
grant execute on function public.fab_conflicts(uuid, date) to authenticated, service_role;
grant execute on function public.fab_mark_ready_email(uuid, text, text, text) to authenticated, service_role;

revoke all on function public.install_booking_clashes(uuid) from public, anon;
grant execute on function public.install_booking_clashes(uuid) to authenticated, service_role;
revoke all on function public.ops_schedule(date, date) from public, anon;
grant execute on function public.ops_schedule(date, date) to authenticated, service_role;
revoke all on function ops.person_day_conflicts(uuid, date, uuid) from public, anon, authenticated;
revoke all on function ops.pick_install_resources(date[], integer, integer, text, integer, boolean) from public, anon, authenticated;
revoke all on function svc.block_message(uuid, date, uuid) from public, anon, authenticated;
revoke all on function ops.assignment_problem(integer, integer, text, integer, boolean, uuid[], date, uuid) from public, anon, authenticated;

