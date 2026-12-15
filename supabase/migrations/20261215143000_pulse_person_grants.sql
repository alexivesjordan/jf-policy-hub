-- Per-person pulse grants. Team and role no longer grant access.
-- Owner, workspace admin, and legacy role admin still have every pulse.
-- A missing grant is no access.
-- team_member_type is only the crew class. Primary field engineers are the
-- default crew. Secondary field engineers can be added by hand.
-- A later access_templates table can seed pulse_grants. Do not infer access
-- from workspace_teams or workspace_role except owner and admin.
-- New file only. Apply on TEST jqdhkrlopmgbwbjebgxy. Do not apply to production.

alter table public.profiles
  add column if not exists team_member_type text not null default 'not_field_engineer',
  add column if not exists crew_order smallint;

alter table public.profiles
  drop constraint if exists profiles_team_member_type_check;

alter table public.profiles
  add constraint profiles_team_member_type_check
    check (team_member_type in ('primary_field_engineer', 'secondary_field_engineer', 'not_field_engineer'));

alter table public.profiles
  drop constraint if exists profiles_crew_order_check;

alter table public.profiles
  add constraint profiles_crew_order_check
    check (crew_order is null or crew_order > 0);

comment on column public.profiles.team_member_type is
  'Crew class only. primary_field_engineer is auto-assigned. secondary_field_engineer is manual. Access does not follow this.';

comment on column public.profiles.crew_order is
  'Preference among primary field engineers. Lower numbers are offered first. Null for everyone else.';

create index if not exists profiles_primary_crew_idx
  on public.profiles (crew_order, id)
  where team_member_type = 'primary_field_engineer' and deleted_at is null;

create table if not exists public.pulse_grants (
  profile_id uuid not null references public.profiles (id) on delete cascade,
  module_id text not null,
  level text not null,
  source text not null default 'direct',
  updated_at timestamptz not null default now(),
  primary key (profile_id, module_id),
  constraint pulse_grants_module_id_check
    check (module_id in ('people', 'service', 'supply', 'operations', 'sales', 'finance', 'logistics', 'policies')),
  constraint pulse_grants_level_check
    check (level in ('none', 'view', 'edit')),
  constraint pulse_grants_source_check
    check (source in ('direct'))
);

comment on table public.pulse_grants is
  'Direct grant per person per pulse. Enforcement reads this and denies when the row is missing. Owner and admin bypass it. source is direct today; a later migration can add template and template_id without changing the meaning of level.';

alter table public.pulse_grants enable row level security;
revoke all on public.pulse_grants from public, anon, authenticated;

create table if not exists ops.pulse_grant_resource_changes (
  profile_id uuid primary key references public.profiles (id) on delete cascade,
  resource_id uuid not null,
  created boolean not null
);

alter table ops.pulse_grant_resource_changes enable row level security;
revoke all on ops.pulse_grant_resource_changes from public, anon, authenticated;

alter table public.access_grants
  add column if not exists pulse_grants jsonb,
  add column if not exists team_member_type text;

alter table public.access_grants
  drop constraint if exists access_grants_team_member_type_check;

alter table public.access_grants
  add constraint access_grants_team_member_type_check
    check (team_member_type is null or team_member_type in ('primary_field_engineer', 'secondary_field_engineer', 'not_field_engineer'));

create or replace function private.normalised_name(p_value text)
returns text
language sql
immutable
set search_path = pg_catalog
as $$
  select lower(regexp_replace(btrim(coalesce(p_value, '')), '[[:space:]]+', ' ', 'g'));
$$;

revoke all on function private.normalised_name(text) from public, anon, authenticated;

create or replace function private.profile_label(p_profile uuid)
returns text
language sql
stable
security definer
set search_path = public, pg_catalog
as $$
  select private.normalised_name(coalesce(
    nullif(p.full_name, ''),
    btrim(coalesce(p.first_name, '') || ' ' || coalesce(p.last_name, ''))
  ))
  from public.profiles p
  where p.id = p_profile;
$$;

revoke all on function private.profile_label(uuid) from public, anon, authenticated;

create or replace function private.replace_pulse_grants(p_profile uuid, p_grants jsonb)
returns void
language plpgsql
security definer
set search_path = public, pg_catalog
as $$
declare
  v_module text;
  v_level text;
  v_modules text[] := array['people', 'service', 'supply', 'operations', 'sales', 'finance', 'logistics'];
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

create or replace function ops.ensure_crew_resource(p_profile uuid)
returns void
language plpgsql
security definer
set search_path = ops, public, pg_catalog
as $$
declare
  v_type text;
  v_label text;
  v_name text;
  v_id uuid;
  v_created boolean := false;
begin
  select team_member_type into v_type from public.profiles where id = p_profile and deleted_at is null;
  if v_type is null or v_type = 'not_field_engineer' then
    return;
  end if;
  v_label := private.profile_label(p_profile);
  select btrim(coalesce(nullif(full_name, ''), btrim(coalesce(first_name, '') || ' ' || coalesce(last_name, ''))))
    into v_name
  from public.profiles where id = p_profile;
  if v_name is null or v_name = '' then
    raise exception 'app: Enter a first and last name.';
  end if;

  select r.id into v_id
  from ops.resources r
  where r.profile_id = p_profile
    and r.resource_type in ('installer', 'helper')
    and r.status = 'active'
  order by case when r.resource_type = 'installer' then 0 else 1 end, r.name
  limit 1;
  if v_id is not null then
    return;
  end if;

  select r.id into v_id
  from ops.resources r
  where r.status = 'active'
    and r.resource_type in ('installer', 'helper')
    and r.profile_id is null
    and private.normalised_name(r.name) = v_label
  limit 1;

  if v_id is null then
    insert into ops.resources (resource_type, name, profile_id, status, has_licence, insured)
    values (
      'installer',
      v_name,
      p_profile,
      'active',
      v_label = 'lewis beale',
      v_label = 'lewis beale'
    )
    returning id into v_id;
    v_created := true;
  else
    update ops.resources set profile_id = p_profile where id = v_id;
  end if;

  insert into ops.pulse_grant_resource_changes (profile_id, resource_id, created)
  values (p_profile, v_id, v_created)
  on conflict (profile_id) do update
    set resource_id = excluded.resource_id, created = excluded.created;
end;
$$;

revoke all on function ops.ensure_crew_resource(uuid) from public, anon, authenticated;

-- Snapshot current effective access before the resolver changes.
insert into public.pulse_grants (profile_id, module_id, level, source)
select p.id, m.module_id,
  case
    when p.workspace_role in ('owner', 'admin') or p.role = 'admin' then 'edit'
    when public.workspace_level(p.id, m.module_id) in ('admin', 'edit') then 'edit'
    when public.workspace_level(p.id, m.module_id) = 'view' then 'view'
    else 'none'
  end,
  'direct'
from public.profiles p
cross join (
  values ('people'), ('service'), ('supply'), ('operations'), ('sales'), ('finance'), ('logistics')
) as m(module_id)
where p.deleted_at is null
on conflict (profile_id, module_id) do update
  set level = excluded.level, source = 'direct', updated_at = now();

-- The app opened Sales for anyone who could open Operations. Keep that as view, not a new write.
update public.pulse_grants as sales
set level = 'view', updated_at = now()
from public.pulse_grants as operations
join public.profiles p on p.id = operations.profile_id
where sales.profile_id = operations.profile_id
  and sales.module_id = 'sales'
  and operations.module_id = 'operations'
  and sales.level = 'none'
  and operations.level in ('view', 'edit')
  and p.workspace_role not in ('owner', 'admin')
  and p.role is distinct from 'admin';

-- Named crew. Everyone else stays Not a field engineer.
update public.profiles
set team_member_type = 'primary_field_engineer',
    crew_order = 1
where deleted_at is null
  and private.profile_label(id) = 'lewis beale';

update public.profiles
set team_member_type = 'primary_field_engineer',
    crew_order = 2
where deleted_at is null
  and private.profile_label(id) = 'christian brown';

update public.profiles
set team_member_type = 'secondary_field_engineer',
    crew_order = null
where deleted_at is null
  and private.profile_label(id) in ('peter stirling', 'ben coe');

select ops.ensure_crew_resource(p.id)
from public.profiles p
where p.deleted_at is null
  and p.team_member_type in ('primary_field_engineer', 'secondary_field_engineer');

create or replace function public.workspace_level(p_profile uuid, p_module text)
returns text
language sql
stable
security definer
set search_path = public
as $$
  select case
    when p.id is null then 'none'
    when p.workspace_role in ('owner', 'admin') or p.role = 'admin' then 'edit'
    else coalesce((
      select case g.level
        when 'edit' then 'edit'
        when 'view' then 'view'
        else 'none'
      end
      from public.pulse_grants g
      where g.profile_id = p.id
        and g.module_id = p_module
    ), 'none')
  end
  from public.profiles p
  where p.id = p_profile
    and p.deleted_at is null;
$$;

comment on function public.workspace_level(uuid, text) is
  'Per-person pulse grant. Owner and admin are edit. A missing grant is none.';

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
  v_modules text[] := array['people', 'service', 'supply', 'operations', 'sales', 'finance', 'logistics'];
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

create or replace function public.workspace_access_row(p_profile uuid, p_module text)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_role text;
  v_legacy text;
  v_level text;
  v_source text;
begin
  if auth.uid() is null then
    raise exception 'app: Sign in first.';
  end if;
  if p_profile is distinct from auth.uid() and not public.workspace_is_admin() then
    raise exception 'app: Only a workspace owner or admin can open this.';
  end if;

  select workspace_role, role into v_role, v_legacy
  from public.profiles
  where id = p_profile and deleted_at is null;
  if v_role is null then
    return jsonb_build_object('pulse', p_module, 'level', 'none', 'source', 'None');
  end if;
  v_level := coalesce(public.workspace_level(p_profile, p_module), 'none');
  if v_role = 'owner' then
    v_source := 'Owner';
  elsif v_role = 'admin' or v_legacy = 'admin' then
    v_source := 'Admin';
  elsif v_level = 'none' then
    v_source := 'None';
  else
    v_source := 'Direct';
  end if;
  return jsonb_build_object('pulse', p_module, 'level', v_level, 'source', v_source);
end;
$$;

create or replace function public.workspace_my_access()
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  select case when auth.uid() is null then null else (
    select jsonb_object_agg(item->>'pulse', item->>'level') || jsonb_build_object(
      'role', (select workspace_role from public.profiles where id = auth.uid()),
      'mode', (select access_mode from public.profiles where id = auth.uid()),
      'team_member_type', (select team_member_type from public.profiles where id = auth.uid())
    )
    from jsonb_array_elements(public.effective_access(auth.uid())) item
  ) end;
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
  v_pulses text[] := array['people', 'service', 'supply', 'operations', 'sales', 'finance', 'logistics'];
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

create or replace function ops.is_field_engineer()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.profiles p
    where p.id = auth.uid()
      and p.team_member_type in ('primary_field_engineer', 'secondary_field_engineer')
      and p.is_active
      and p.access_granted
      and p.deleted_at is null
      and not public.workspace_is_admin()
  );
$$;

revoke all on function ops.is_field_engineer() from public, anon, authenticated;

create or replace function ops.primary_installer_ids()
returns uuid[]
language sql
stable
set search_path = ops, public
as $$
  select coalesce(array_agg(r.id order by p.crew_order nulls last, r.name, r.id), '{}'::uuid[])
  from public.profiles p
  join ops.resources r on r.profile_id = p.id
  where p.team_member_type = 'primary_field_engineer'
    and p.deleted_at is null
    and p.is_active
    and r.status = 'active'
    and r.resource_type = 'installer';
$$;

revoke all on function ops.primary_installer_ids() from public, anon, authenticated;

create or replace function ops.apply_default_crew(p_days date[], p_crew integer, p_ids uuid[])
returns uuid[]
language plpgsql
stable
set search_path = ops, public
as $$
declare
  v_primaries uuid[] := ops.primary_installer_ids();
  v_installers uuid[] := '{}';
  v_rest uuid[] := '{}';
  v_pref uuid[] := '{}';
  v_id uuid;
  v_keep integer;
  v_slots integer;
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
  v_slots := least(greatest(coalesce(p_crew, 1), 1), v_keep);
  if v_primaries is not null then
    foreach v_id in array v_primaries loop
      if coalesce(array_length(v_pref, 1), 0) >= v_slots then
        exit;
      end if;
      if ops.resource_free_for_days(v_id, p_days) then
        v_pref := v_pref || v_id;
      end if;
    end loop;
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
  v_primaries uuid[] := ops.primary_installer_ids();
  v_added integer := 0;
  v_need integer := greatest(coalesce(p_crew, 1), 1);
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
  if v_primaries is not null then
    foreach v_id in array v_primaries loop
      exit when v_added >= v_need;
      v_ids := v_ids || v_id;
      v_added := v_added + 1;
    end loop;
  end if;
  return v_ids;
end;
$$;

revoke all on function ops.apply_default_crew(date[], integer, uuid[]) from public, anon, authenticated;
revoke all on function ops.default_request_resources(integer, text, integer) from public, anon, authenticated;

create or replace function public.workspace_save_user(
  p_profile uuid,
  p_active boolean,
  p_grants jsonb,
  p_team_member_type text
)
returns void
language plpgsql
security definer
set search_path = public, ops
as $$
declare
  v_before jsonb;
  v_after jsonb;
  v_role text;
  v_legacy text;
  v_order smallint;
begin
  if not public.workspace_is_admin() then
    raise exception 'app: Only a workspace owner or admin can edit users.';
  end if;
  if p_team_member_type not in ('primary_field_engineer', 'secondary_field_engineer', 'not_field_engineer') then
    raise exception 'app: Choose a team member type.';
  end if;

  select jsonb_build_object('workspace_role', p.workspace_role, 'is_active', p.is_active, 'team_member_type', p.team_member_type),
         p.workspace_role, p.role
    into v_before, v_role, v_legacy
  from public.profiles p
  where p.id = p_profile and p.deleted_at is null;
  if v_before is null then
    raise exception 'app: That person could not be found.';
  end if;

  if p_team_member_type = 'primary_field_engineer' then
    select crew_order into v_order from public.profiles where id = p_profile;
    if v_order is null then
      select coalesce(max(crew_order), 0) + 1 into v_order
      from public.profiles
      where team_member_type = 'primary_field_engineer' and deleted_at is null;
    end if;
  else
    v_order := null;
  end if;

  update public.profiles
  set is_active = p_active,
      access_granted = p_active,
      team_member_type = p_team_member_type,
      crew_order = v_order
  where id = p_profile;

  if v_role not in ('owner', 'admin') and v_legacy is distinct from 'admin' then
    perform private.replace_pulse_grants(p_profile, coalesce(p_grants, '{}'::jsonb));
  end if;

  if p_team_member_type = 'not_field_engineer' then
    update ops.resources
    set profile_id = null
    where profile_id = p_profile
      and resource_type in ('installer', 'helper');
    delete from ops.install_office_staff where profile_id = p_profile;
  else
    delete from ops.install_office_staff where profile_id = p_profile;
    perform ops.ensure_crew_resource(p_profile);
  end if;

  select jsonb_build_object('workspace_role', p.workspace_role, 'is_active', p.is_active, 'team_member_type', p.team_member_type)
    into v_after
  from public.profiles p
  where p.id = p_profile;
  perform public.write_access_audit('user.access_changed', 'profile', p_profile, v_before, v_after);
end;
$$;

drop function if exists public.workspace_save_user(uuid, text, text, uuid[], jsonb, boolean);

create or replace function public.workspace_prepare_invite(
  p_email text,
  p_first_name text,
  p_last_name text,
  p_grants jsonb,
  p_team_member_type text
)
returns jsonb
language plpgsql
security definer
set search_path = public, ops
as $$
declare
  v_email text := lower(trim(coalesce(p_email, '')));
  v_first text := nullif(btrim(coalesce(p_first_name, '')), '');
  v_last text := nullif(btrim(coalesce(p_last_name, '')), '');
  v_user_id uuid;
  v_existing boolean := false;
  v_full text;
  v_role text;
  v_legacy text;
  v_people boolean;
begin
  if not public.workspace_is_admin() then
    raise exception 'app: Only a workspace owner or admin can invite someone.';
  end if;
  if v_email !~ '^[^@[:space:]]+@jordanfitness\.com$' then
    raise exception 'app: Use a @jordanfitness.com email address.';
  end if;
  if v_first is null or v_last is null or char_length(v_first) > 80 or char_length(v_last) > 80 then
    raise exception 'app: Enter a first and last name.';
  end if;
  if p_team_member_type not in ('primary_field_engineer', 'secondary_field_engineer', 'not_field_engineer') then
    raise exception 'app: Choose a team member type.';
  end if;
  v_full := v_first || ' ' || v_last;
  v_people := private.normalised_name(coalesce(p_grants ->> 'people', 'none')) in ('view', 'edit', 'admin');

  insert into public.access_grants (email, full_name, first_name, last_name, role, people_enabled, invited_by, pulse_grants, team_member_type)
  values (v_email, v_full, v_first, v_last, 'staff', v_people, auth.uid(), coalesce(p_grants, '{}'::jsonb), p_team_member_type)
  on conflict (email) do update
    set full_name = excluded.full_name,
        first_name = excluded.first_name,
        last_name = excluded.last_name,
        role = 'staff',
        people_enabled = excluded.people_enabled,
        invited_by = excluded.invited_by,
        pulse_grants = excluded.pulse_grants,
        team_member_type = excluded.team_member_type,
        updated_at = now();

  select id into v_user_id from auth.users where lower(email) = v_email limit 1;
  if v_user_id is not null then
    v_existing := true;
    select workspace_role, role into v_role, v_legacy
    from public.profiles where id = v_user_id;
    update public.profiles
    set first_name = v_first,
        last_name = v_last,
        is_active = true,
        access_granted = true,
        team_member_type = p_team_member_type
    where id = v_user_id;
    if v_role not in ('owner', 'admin') and v_legacy is distinct from 'admin' then
      update public.profiles
      set role = 'staff', workspace_role = 'member'
      where id = v_user_id and workspace_role not in ('owner', 'admin');
      perform private.replace_pulse_grants(v_user_id, coalesce(p_grants, '{}'::jsonb));
    end if;
    if p_team_member_type = 'primary_field_engineer' then
      update public.profiles
      set crew_order = coalesce(crew_order, (
        select coalesce(max(other.crew_order), 0) + 1
        from public.profiles other
        where other.team_member_type = 'primary_field_engineer' and other.id <> v_user_id
      ))
      where id = v_user_id and crew_order is null;
    else
      update public.profiles set crew_order = null where id = v_user_id;
    end if;
    if p_team_member_type = 'not_field_engineer' then
      update ops.resources
      set profile_id = null
      where profile_id = v_user_id and resource_type in ('installer', 'helper');
    else
      perform ops.ensure_crew_resource(v_user_id);
    end if;
  end if;

  perform public.write_access_audit(
    'user.invited', 'profile', v_user_id, null,
    jsonb_build_object('email', v_email, 'first_name', v_first, 'last_name', v_last, 'team_member_type', p_team_member_type, 'already_registered', v_existing)
  );

  return jsonb_build_object('email', v_email, 'role', 'staff', 'already_registered', v_existing, 'user_id', v_user_id);
end;
$$;

drop function if exists public.workspace_prepare_invite(text, text, text, text);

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
      'sales', 'edit', 'finance', 'edit', 'logistics', 'edit'
    ));
  end if;

  return new;
end;
$$;

revoke all on function public.workspace_level(uuid, text) from public, anon;
revoke all on function public.effective_access(uuid) from public, anon;
revoke all on function public.workspace_access_row(uuid, text) from public, anon;
revoke all on function public.workspace_my_access() from public, anon;
revoke all on function public.workspace_member(uuid) from public, anon;
revoke all on function public.workspace_save_user(uuid, boolean, jsonb, text) from public, anon;
revoke all on function public.workspace_prepare_invite(text, text, text, jsonb, text) from public, anon;

grant execute on function public.workspace_level(uuid, text) to authenticated, service_role;
grant execute on function public.effective_access(uuid) to authenticated, service_role;
grant execute on function public.workspace_access_row(uuid, text) to authenticated, service_role;
grant execute on function public.workspace_my_access() to authenticated, service_role;
grant execute on function public.workspace_member(uuid) to authenticated, service_role;
grant execute on function public.workspace_save_user(uuid, boolean, jsonb, text) to authenticated, service_role;
grant execute on function public.workspace_prepare_invite(text, text, text, jsonb, text) to authenticated, service_role;
