-- Owner reset of another person's two-step sign-in.
-- New file only. Does not drop recovery tables or edit earlier migrations.
-- Do not apply to production. Alex applies this.
--
-- Forward changes add an append-only audit, a one-sign-in enrolment hold,
-- and replace two_step_due and two_step_recovery_redeem.
-- Applying this file does not delete factors, profiles, or recovery hashes.

create table core.two_step_reset_required (
  profile_id uuid primary key references public.profiles (id) on delete cascade,
  created_at timestamptz not null default now()
);

create table core.two_step_reset_audit (
  id uuid primary key default gen_random_uuid(),
  actor_id uuid not null,
  target_id uuid not null,
  reason text not null,
  result text not null,
  created_at timestamptz not null default now(),
  constraint two_step_reset_audit_reason_len check (char_length(btrim(reason)) >= 8),
  constraint two_step_reset_audit_result_check check (result = 'cleared')
);

create index two_step_reset_audit_created_idx
  on core.two_step_reset_audit (created_at desc);

comment on table core.two_step_reset_audit is
  'Append-only record of an owner resetting someone else''s two-step sign-in.';

alter table core.two_step_reset_required enable row level security;
alter table core.two_step_reset_required force row level security;
alter table core.two_step_reset_audit enable row level security;
alter table core.two_step_reset_audit force row level security;

revoke all on table core.two_step_reset_required from public, anon, authenticated;
revoke all on table core.two_step_reset_audit from public, anon, authenticated;

grant select on table core.two_step_reset_audit to authenticated;

create policy two_step_reset_audit_owner_read
  on core.two_step_reset_audit
  for select
  to authenticated
  using (
    exists (
      select 1
      from public.profiles
      where id = (select auth.uid())
        and workspace_role = 'owner'
        and is_active
        and access_granted
        and deleted_at is null
    )
  );

create or replace function core.prevent_two_step_reset_audit_change()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  raise exception 'core.two_step_reset_audit is immutable';
end;
$$;

create trigger two_step_reset_audit_immutable
before update or delete on core.two_step_reset_audit
for each row execute function core.prevent_two_step_reset_audit_change();

revoke all on function core.prevent_two_step_reset_audit_change() from public, anon, authenticated;

create or replace function public.two_step_due()
returns boolean
language plpgsql
stable
security definer
set search_path = core, public, hr
as $$
declare
  v_role text;
  v_created timestamptz;
  v_grace integer;
  v_roles text[];
  v_released timestamptz;
  v_on boolean;
  v_start timestamptz;
begin
  if auth.uid() is null then
    return false;
  end if;
  -- A reset forces the wizard, including for an owner, until this session is aal2.
  if exists (
    select 1
    from core.two_step_reset_required
    where profile_id = auth.uid()
  ) and coalesce(auth.jwt()->>'aal', '') is distinct from 'aal2' then
    return true;
  end if;
  if core.session_verified() then
    return false;
  end if;
  select enforcement_enabled, grace_days, required_roles, released_at
    into v_on, v_grace, v_roles, v_released
  from core.security_policy
  where id = 1;
  if coalesce(v_on, true) = false then
    return false;
  end if;
  select workspace_role, created_at into v_role, v_created
  from public.profiles
  where id = auth.uid();
  if v_role = 'owner' then
    return false;
  end if;
  v_start := greatest(v_created, v_released);
  if v_start is null or now() < v_start + make_interval(days => coalesce(v_grace, 7)) then
    return false;
  end if;
  return v_role = any (coalesce(v_roles, array[]::text[]))
    or hr.is_director()
    or exists (
      select 1
      from hr.employees manager
      join hr.employees report on report.manager_id = manager.id
      where manager.profile_id = auth.uid()
    );
end;
$$;

create or replace function public.two_step_reset_clear()
returns void
language plpgsql
security definer
set search_path = core, public
as $$
begin
  if auth.uid() is null then
    return;
  end if;
  if coalesce(auth.jwt()->>'aal', '') is distinct from 'aal2' then
    return;
  end if;
  delete from core.two_step_reset_required where profile_id = auth.uid();
end;
$$;

create or replace function public.two_step_owner_reset(p_target uuid, p_reason text, p_commit boolean default true)
returns jsonb
language plpgsql
security definer
set search_path = core, public, auth
as $$
declare
  v_email text;
  v_reason text;
begin
  if auth.uid() is null then
    raise exception 'app: Sign in first.';
  end if;
  if not exists (
    select 1
    from public.profiles
    where id = auth.uid()
      and workspace_role = 'owner'
      and is_active
      and access_granted
      and deleted_at is null
  ) then
    raise exception 'app: Only an owner can reset two-step.';
  end if;
  -- Email and recovery sessions pass core.session_verified() and stay aal1.
  if coalesce(auth.jwt()->>'aal', '') is distinct from 'aal2' then
    raise exception 'app: Use your authenticator first.';
  end if;
  v_reason := btrim(coalesce(p_reason, ''));
  if char_length(v_reason) < 8 then
    raise exception 'app: Add a reason.';
  end if;
  if p_target is not distinct from auth.uid() then
    raise exception 'app: Use the setup wizard for your own account.';
  end if;
  select email into v_email
  from public.profiles
  where id = p_target
    and deleted_at is null;
  if not found then
    raise exception 'app: That person was not found.';
  end if;
  if coalesce(p_commit, true) = false then
    return jsonb_build_object('email', coalesce(v_email, ''));
  end if;

  delete from core.recovery_codes where profile_id = p_target;
  delete from core.two_step_setup where profile_id = p_target;
  delete from core.verified_sessions where profile_id = p_target;
  delete from core.trusted_devices where profile_id = p_target;
  delete from auth.sessions where user_id = p_target;
  insert into core.two_step_reset_required (profile_id)
  values (p_target)
  on conflict (profile_id) do nothing;
  insert into core.two_step_reset_audit (actor_id, target_id, reason, result)
  values (auth.uid(), p_target, v_reason, 'cleared');
  return jsonb_build_object('email', coalesce(v_email, ''));
end;
$$;

create or replace function public.two_step_reset_audit_list()
returns jsonb
language plpgsql
stable
security definer
set search_path = core, public
as $$
begin
  if auth.uid() is null then
    raise exception 'app: Sign in first.';
  end if;
  if not exists (
    select 1
    from public.profiles
    where id = auth.uid()
      and workspace_role = 'owner'
      and is_active
      and access_granted
      and deleted_at is null
  ) then
    raise exception 'app: Only an owner can open this.';
  end if;
  return coalesce((
    select jsonb_agg(
      jsonb_build_object(
        'id', audit_row.id,
        'created_at', audit_row.created_at,
        'actor_id', audit_row.actor_id,
        'target_id', audit_row.target_id,
        'reason', audit_row.reason,
        'result', audit_row.result,
        'actor_name', audit_row.actor_name,
        'target_name', audit_row.target_name,
        'target_email', audit_row.target_email
      )
      order by audit_row.created_at desc
    )
    from (
      select
        a.id,
        a.created_at,
        a.actor_id,
        a.target_id,
        a.reason,
        a.result,
        coalesce(actor.full_name, actor.email, '') as actor_name,
        coalesce(target.full_name, target.email, '') as target_name,
        coalesce(target.email, '') as target_email
      from core.two_step_reset_audit a
      left join public.profiles actor on actor.id = a.actor_id
      left join public.profiles target on target.id = a.target_id
      order by a.created_at desc
      limit 50
    ) audit_row
  ), '[]'::jsonb);
end;
$$;

-- Redeem stays in the database. It no longer writes a verified session.
create or replace function public.two_step_recovery_redeem(p_hash text)
returns boolean
language plpgsql
security definer
set search_path = core, public
as $$
begin
  return false;
end;
$$;

revoke all on function public.two_step_due() from public, anon;
revoke all on function public.two_step_reset_clear() from public, anon;
revoke all on function public.two_step_owner_reset(uuid, text, boolean) from public, anon;
revoke all on function public.two_step_reset_audit_list() from public, anon;
revoke all on function public.two_step_recovery_redeem(text) from public, anon;

grant execute on function public.two_step_due() to authenticated, service_role;
grant execute on function public.two_step_reset_clear() to authenticated, service_role;
grant execute on function public.two_step_owner_reset(uuid, text, boolean) to authenticated, service_role;
grant execute on function public.two_step_reset_audit_list() to authenticated, service_role;
grant execute on function public.two_step_recovery_redeem(text) to authenticated, service_role;
