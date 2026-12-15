-- Removes the line manager and the manager role added by 20261215170000.
-- DESTRUCTIVE: anyone whose role is manager becomes member.
-- Line manager values stored in profiles.manager_id are dropped.
-- Pulse grants are left as they are.
-- Do not apply to production. Test inside a transaction on TEST first.

update public.profiles
set workspace_role = 'member'
where workspace_role = 'manager';

drop trigger if exists profiles_guard_role on public.profiles;
drop function if exists public.guard_profile_role();

drop function if exists public.workspace_set_role(uuid, text, uuid);
drop function if exists public.workspace_people();

alter table public.profiles drop constraint if exists profiles_manager_not_self;
alter table public.profiles drop column if exists manager_id;

alter table public.profiles drop constraint if exists profiles_workspace_role_check;
alter table public.profiles
  add constraint profiles_workspace_role_check
    check (workspace_role in ('owner', 'admin', 'member', 'guest'));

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
