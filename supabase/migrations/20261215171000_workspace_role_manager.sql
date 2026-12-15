-- Role and line manager on each person.
-- Owner, admin, manager, member, and guest. Manager is a label only:
-- it does not change per-pulse grants. Owners already have every pulse.
-- Only an owner can change a role or a line manager, through workspace_set_role.
-- Do not apply to production.

alter table public.profiles
  drop constraint if exists profiles_workspace_role_check;

alter table public.profiles
  add constraint profiles_workspace_role_check
    check (workspace_role in ('owner', 'admin', 'manager', 'member', 'guest'));

alter table public.profiles
  add column if not exists manager_id uuid references public.profiles (id) on delete set null;

alter table public.profiles
  drop constraint if exists profiles_manager_not_self;

alter table public.profiles
  add constraint profiles_manager_not_self
    check (manager_id is distinct from id);

create index if not exists profiles_manager_id_idx
  on public.profiles (manager_id)
  where manager_id is not null;

comment on column public.profiles.manager_id is
  'Line manager for a manager or member. Not the org-chart seat, and not a second copy of hr.employees.manager_id.';

-- Direct updates from a signed-in session cannot change role or manager.
-- workspace_set_role runs as its owner, so this trigger lets that function through.
create or replace function public.guard_profile_role()
returns trigger
language plpgsql
security invoker
set search_path = public
as $$
begin
  if tg_op <> 'UPDATE' then
    return new;
  end if;
  if new.workspace_role is not distinct from old.workspace_role
     and new.manager_id is not distinct from old.manager_id then
    return new;
  end if;
  if current_user in ('postgres', 'supabase_admin') then
    return new;
  end if;
  if current_setting('orbit.profile_sync', true) = 'on' then
    return new;
  end if;
  raise exception 'app: Only an owner can change a role.';
end;
$$;

drop trigger if exists profiles_guard_role on public.profiles;
create trigger profiles_guard_role
before update on public.profiles
for each row execute function public.guard_profile_role();

revoke all on function public.guard_profile_role() from public, anon, authenticated;

create or replace function public.workspace_set_role(
  p_profile uuid,
  p_role text,
  p_manager uuid
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_old public.profiles%rowtype;
  v_manager uuid;
  v_others integer;
begin
  if not public.workspace_is_owner() then
    raise exception 'app: Only an owner can change a role.';
  end if;
  if p_role not in ('owner', 'admin', 'manager', 'member', 'guest') then
    raise exception 'app: Choose a role.';
  end if;

  select * into v_old
  from public.profiles
  where id = p_profile and deleted_at is null;
  if v_old.id is null then
    raise exception 'app: That person could not be found.';
  end if;

  if p_role in ('manager', 'member') then
    v_manager := p_manager;
  else
    v_manager := null;
  end if;

  if v_manager is not null then
    if v_manager = p_profile then
      raise exception 'app: A person cannot be their own manager.';
    end if;
    if not exists (
      select 1 from public.profiles
      where id = v_manager and deleted_at is null
    ) then
      raise exception 'app: Choose a manager.';
    end if;
  end if;

  if v_old.workspace_role = 'owner'
     and v_old.is_active
     and p_role is distinct from 'owner'
  then
    select count(*) into v_others
    from public.profiles
    where id <> p_profile
      and workspace_role = 'owner'
      and is_active
      and deleted_at is null;
    if v_others = 0 then
      raise exception 'app: The last owner cannot be removed.';
    end if;
  end if;

  if v_old.workspace_role is not distinct from p_role
     and v_old.manager_id is not distinct from v_manager
     and (
       (p_role in ('owner', 'admin') and v_old.role = 'admin')
       or (p_role not in ('owner', 'admin') and v_old.role is distinct from 'admin')
     )
  then
    return;
  end if;

  perform set_config('orbit.profile_sync', 'on', true);
  update public.profiles
  set workspace_role = p_role,
      manager_id = v_manager,
      role = case when p_role in ('owner', 'admin') then 'admin' else 'staff' end
  where id = p_profile;

  perform public.write_access_audit(
    'user.role_changed',
    'profile',
    p_profile,
    jsonb_build_object('workspace_role', v_old.workspace_role, 'manager_id', v_old.manager_id, 'role', v_old.role),
    jsonb_build_object('workspace_role', p_role, 'manager_id', v_manager)
  );
end;
$$;

comment on function public.workspace_set_role(uuid, text, uuid) is
  'Owner-only role and line manager. Does not change pulse grants.';

revoke all on function public.workspace_set_role(uuid, text, uuid) from public, anon, authenticated;
grant execute on function public.workspace_set_role(uuid, text, uuid) to authenticated, service_role;

create or replace function public.workspace_people()
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  if not public.workspace_is_admin() then
    raise exception 'app: Only a workspace owner or admin can open this.';
  end if;
  return coalesce((
    select jsonb_agg(
      jsonb_build_object(
        'id', p.id,
        'name', coalesce(
          nullif(btrim(p.full_name), ''),
          nullif(btrim(concat_ws(' ', p.first_name, p.last_name)), ''),
          p.email
        ),
        'workspace_role', p.workspace_role,
        'is_active', p.is_active
      )
      order by coalesce(
        nullif(btrim(p.full_name), ''),
        nullif(btrim(concat_ws(' ', p.first_name, p.last_name)), ''),
        p.email
      )
    )
    from public.profiles p
    where p.deleted_at is null
  ), '[]'::jsonb);
end;
$$;

revoke all on function public.workspace_people() from public, anon, authenticated;
grant execute on function public.workspace_people() to authenticated, service_role;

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
