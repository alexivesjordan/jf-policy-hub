-- Restores team/role access and removes per-person pulse grants.
-- DESTRUCTIVE: grants edited after this migration are discarded.
-- Installer resources created by the migration are deleted only when they have
-- no booking. A booked resource is left in place and is not unlinked.
-- Do not apply to production. Test inside a transaction on TEST first.

-- Remove login links this migration added, then delete unbooked resources it created.
update ops.resources r
set profile_id = null
from ops.pulse_grant_resource_changes c
where c.resource_id = r.id
  and c.created
  and not exists (select 1 from ops.reservations x where x.resource_id = r.id)
  and not exists (select 1 from ops.install_reservations x where x.resource_id = r.id);

delete from ops.resources r
using ops.pulse_grant_resource_changes c
where c.resource_id = r.id
  and c.created
  and r.profile_id is null
  and not exists (select 1 from ops.reservations x where x.resource_id = r.id)
  and not exists (select 1 from ops.install_reservations x where x.resource_id = r.id);


create or replace function public.effective_access(p_profile uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_mode text;
  v_role text;
  v_pulse text;
  v_level text;
  v_source text;
  v_team text;
  v_rows jsonb := '[]'::jsonb;
begin
  select access_mode, workspace_role into v_mode, v_role
  from public.profiles
  where id = p_profile;

  for v_pulse in
    select id from core.pulses where status = 'active' order by id
  loop
    v_team := null;
    v_level := null;
    if v_role is null then
      v_level := 'none';
      v_source := 'None';
    elsif v_mode = 'custom' then
      select access_level into v_level
      from public.module_access
      where profile_id = p_profile and module_id = v_pulse;
      v_level := coalesce(v_level, 'none');
      v_source := 'Override';
    elsif v_role = 'owner' then
      v_level := 'admin';
      v_source := 'Owner';
    elsif v_role = 'admin' then
      v_level := 'admin';
      v_source := 'Admin';
    elsif v_role = 'guest' then
      v_level := 'none';
      v_source := 'None';
    else
      select t.name, a.access_level into v_team, v_level
      from public.workspace_team_access a
      join public.workspace_team_members m on m.team_id = a.team_id
      join public.workspace_teams t on t.id = a.team_id
      where m.profile_id = p_profile
        and a.module_id = v_pulse
        and a.access_level in ('view', 'edit', 'admin')
        and t.archived_at is null
      order by case a.access_level when 'admin' then 3 when 'edit' then 2 else 1 end desc, t.name
      limit 1;
      v_level := coalesce(v_level, 'none');
      if v_role = 'viewer' and v_level <> 'none' then
        v_level := 'view';
      elsif v_role = 'manager' and v_level = 'none' then
        v_level := 'view';
        v_source := 'Manager';
      end if;
      if v_source is null then
        v_source := case when v_team is not null and v_level <> 'none' then v_team else 'None' end;
      end if;
    end if;
    v_rows := v_rows || jsonb_build_array(jsonb_build_object('pulse', v_pulse, 'level', v_level, 'source', v_source));
    v_source := null;
  end loop;
  return v_rows;
end;
$$;


create or replace function public.workspace_level(p_profile uuid, p_module text)
returns text
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(
    (
      select item->>'level'
      from jsonb_array_elements(public.effective_access(p_profile)) item
      where item->>'pulse' = p_module
    ),
    'none'
  );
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
      'mode', (select access_mode from public.profiles where id = auth.uid())
    )
    from jsonb_array_elements(public.effective_access(auth.uid())) item
  ) end;
$$;


create or replace function public.workspace_access_row(p_profile uuid, p_module text)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_mode text;
  v_role text;
  v_level text;
  v_team text;
  v_source text;
begin
  if auth.uid() is null then
    raise exception 'app: Sign in first.';
  end if;
  if p_profile is distinct from auth.uid() and not public.workspace_is_admin() then
    raise exception 'app: Only a workspace owner or admin can open this.';
  end if;

  select access_mode, workspace_role into v_mode, v_role
  from public.profiles
  where id = p_profile;
  if v_role is null then
    return jsonb_build_object('pulse', p_module, 'level', 'none', 'source', 'None');
  end if;

  if v_mode = 'custom' then
    select access_level into v_level
    from public.module_access
    where profile_id = p_profile and module_id = p_module;
    return jsonb_build_object('pulse', p_module, 'level', coalesce(v_level, 'none'), 'source', 'Override');
  end if;

  select t.name into v_team
  from public.workspace_team_access a
  join public.workspace_team_members m on m.team_id = a.team_id
  join public.workspace_teams t on t.id = a.team_id
  where m.profile_id = p_profile
    and a.module_id = p_module
    and a.access_level in ('view', 'edit')
  order by case a.access_level when 'edit' then 2 else 1 end desc, t.name
  limit 1;

  v_level := public.workspace_level(p_profile, p_module);
  if v_role = 'owner' then
    v_source := 'Owner';
  elsif v_role = 'admin' then
    v_source := 'Admin';
  elsif v_team is not null and v_level <> 'none' then
    v_source := v_team;
  elsif v_role = 'manager' and v_level <> 'none' then
    v_source := 'Manager';
  else
    v_source := 'None';
  end if;
  return jsonb_build_object('pulse', p_module, 'level', v_level, 'source', v_source);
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
  v_pulses text[] := array['people', 'operations', 'sales', 'logistics'];
begin
  if not public.workspace_is_admin() then
    raise exception 'app: Only a workspace owner or admin can open this.';
  end if;
  select * into v_row from public.profiles where id = p_id;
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


create or replace function public.workspace_save_user(
  p_profile uuid,
  p_workspace_role text,
  p_access_mode text,
  p_team_ids uuid[],
  p_custom jsonb,
  p_active boolean
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_module text;
  v_level text;
  v_before jsonb;
  v_after jsonb;
begin
  if not public.workspace_is_admin() then
    raise exception 'app: Only a workspace owner or admin can edit users.';
  end if;
  if p_workspace_role not in ('owner', 'admin', 'member', 'guest') then
    raise exception 'app: Choose a workspace role.';
  end if;
  if p_access_mode not in ('follow', 'custom') then
    raise exception 'app: Choose how access is resolved.';
  end if;

  select jsonb_build_object('workspace_role', p.workspace_role, 'is_active', p.is_active)
  into v_before
  from public.profiles p
  where p.id = p_profile;
  if v_before is null then
    raise exception 'app: That person could not be found.';
  end if;

  update public.profiles
  set workspace_role = p_workspace_role,
      access_mode = p_access_mode,
      is_active = p_active,
      access_granted = p_active,
      role = case when p_workspace_role in ('owner', 'admin') then 'admin' else 'staff' end
  where id = p_profile;

  delete from public.workspace_team_members where profile_id = p_profile;
  insert into public.workspace_team_members (team_id, profile_id)
  select team_id, p_profile
  from unnest(coalesce(p_team_ids, '{}'::uuid[])) as team_id;

  if p_access_mode = 'custom' and p_custom is not null then
    for v_module, v_level in select key, value from jsonb_each_text(p_custom)
    loop
      if v_module in ('people', 'service', 'supply', 'operations', 'sales', 'finance', 'logistics', 'policies')
         and v_level in ('none', 'view', 'edit', 'admin') then
        insert into public.module_access (profile_id, module_id, enabled, access_level)
        values (p_profile, v_module, v_level <> 'none', v_level)
        on conflict (profile_id, module_id) do update
          set enabled = excluded.enabled, access_level = excluded.access_level;
      end if;
    end loop;
  end if;

  select jsonb_build_object('workspace_role', p.workspace_role, 'is_active', p.is_active)
  into v_after
  from public.profiles p
  where p.id = p_profile;
  perform public.write_access_audit('user.access_changed', 'profile', p_profile, v_before, v_after);
end;
$$;


create or replace function public.workspace_prepare_invite(
  p_email text,
  p_first_name text,
  p_last_name text,
  p_workspace_role text
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_email text := lower(trim(coalesce(p_email, '')));
  v_first text := nullif(btrim(coalesce(p_first_name, '')), '');
  v_last text := nullif(btrim(coalesce(p_last_name, '')), '');
  v_workspace text := p_workspace_role;
  v_role text;
  v_user_id uuid;
  v_profile_id uuid;
  v_existing boolean := false;
  v_full text;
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
  if v_workspace not in ('owner', 'admin', 'manager', 'member', 'viewer') then
    raise exception 'app: Choose a workspace role.';
  end if;
  v_role := case
    when v_workspace in ('owner', 'admin') then 'admin'
    when v_workspace = 'manager' then 'approver'
    else 'staff'
  end;
  v_full := v_first || ' ' || v_last;

  insert into public.access_grants (email, full_name, first_name, last_name, role, people_enabled, invited_by)
  values (v_email, v_full, v_first, v_last, v_role, true, auth.uid())
  on conflict (email) do update
    set full_name = excluded.full_name,
        first_name = excluded.first_name,
        last_name = excluded.last_name,
        role = excluded.role,
        people_enabled = true,
        invited_by = excluded.invited_by,
        updated_at = now();

  select id into v_user_id from auth.users where lower(email) = v_email limit 1;
  if v_user_id is not null then
    v_existing := true;
    update public.profiles
    set first_name = v_first,
        last_name = v_last,
        role = v_role,
        workspace_role = v_workspace,
        access_mode = 'follow',
        is_active = true,
        access_granted = true
    where id = v_user_id;
    perform private.seed_module_access(v_user_id, true);
  end if;

  select id into v_profile_id
  from public.profiles
  where id = v_user_id or lower(email) = v_email
  order by case when id = v_user_id then 0 else 1 end
  limit 1;

  perform public.write_access_audit(
    'user.invited', 'profile', v_profile_id, null,
    jsonb_build_object('email', v_email, 'first_name', v_first, 'last_name', v_last, 'workspace_role', v_workspace, 'already_registered', v_existing)
  );

  return jsonb_build_object('email', v_email, 'role', v_role, 'already_registered', v_existing, 'user_id', v_user_id);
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
  return new;
end;
$$;


create or replace function ops.is_field_engineer()
returns boolean
language sql
stable
security definer
set search_path = ops, public
as $$
  select auth.uid() is not null
    and not public.workspace_is_admin()
    and not exists (
      select 1 from ops.install_office_staff s where s.profile_id = auth.uid()
    )
    and (
      exists (
        select 1 from ops.resources r
        where r.profile_id = auth.uid()
          and r.resource_type in ('installer', 'helper')
          and r.status = 'active'
      )
      or exists (
        select 1
        from public.workspace_team_members m
        join public.workspace_teams t on t.id = m.team_id
        where m.profile_id = auth.uid()
          and t.name = 'Installs'
      )
    );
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


drop function if exists public.workspace_save_user(uuid, boolean, jsonb, text);
drop function if exists public.workspace_prepare_invite(text, text, text, jsonb, text);
drop function if exists ops.ensure_crew_resource(uuid);
drop function if exists ops.primary_installer_ids();
drop function if exists private.replace_pulse_grants(uuid, jsonb);
drop function if exists private.profile_label(uuid);
drop function if exists private.normalised_name(text);

alter table public.profiles drop constraint if exists profiles_team_member_type_check;
alter table public.profiles drop constraint if exists profiles_crew_order_check;
drop index if exists public.profiles_primary_crew_idx;
alter table public.profiles drop column if exists team_member_type;
alter table public.profiles drop column if exists crew_order;

alter table public.access_grants drop constraint if exists access_grants_team_member_type_check;
alter table public.access_grants drop column if exists pulse_grants;
alter table public.access_grants drop column if exists team_member_type;

drop table if exists ops.pulse_grant_resource_changes;
drop table if exists public.pulse_grants;

revoke all on function public.workspace_level(uuid, text) from public, anon;
revoke all on function public.effective_access(uuid) from public, anon;
revoke all on function public.workspace_my_access() from public, anon;
revoke all on function public.workspace_access_row(uuid, text) from public, anon;
revoke all on function public.workspace_member(uuid) from public, anon;
revoke all on function public.workspace_save_user(uuid, text, text, uuid[], jsonb, boolean) from public, anon;
revoke all on function public.workspace_prepare_invite(text, text, text, text) from public, anon;
revoke all on function ops.is_field_engineer() from public, anon, authenticated;
revoke all on function ops.apply_default_crew(date[], integer, uuid[]) from public, anon, authenticated;
revoke all on function ops.default_request_resources(integer, text, integer) from public, anon, authenticated;

grant execute on function public.workspace_level(uuid, text) to authenticated, service_role;
grant execute on function public.effective_access(uuid) to authenticated, service_role;
grant execute on function public.workspace_my_access() to authenticated, service_role;
grant execute on function public.workspace_access_row(uuid, text) to authenticated, service_role;
grant execute on function public.workspace_member(uuid) to authenticated, service_role;
grant execute on function public.workspace_save_user(uuid, text, text, uuid[], jsonb, boolean) to authenticated, service_role;
grant execute on function public.workspace_prepare_invite(text, text, text, text) to authenticated, service_role;
