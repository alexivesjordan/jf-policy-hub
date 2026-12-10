-- Rolls back 20261204190000_two_step_owner_reset.sql.
-- Destructive: deletes two-step reset audit rows and enrolment holds.
-- Restores two_step_due and two_step_recovery_redeem.
-- Does not drop recovery-code tables or delete authenticator factors.
-- Do not run on production unless Alex is reversing this release.

drop function if exists public.two_step_owner_reset(uuid, text, boolean);
drop function if exists public.two_step_reset_audit_list();
drop function if exists public.two_step_reset_clear();

drop trigger if exists two_step_reset_audit_immutable on core.two_step_reset_audit;
drop function if exists core.prevent_two_step_reset_audit_change();
drop table if exists core.two_step_reset_audit;
drop table if exists core.two_step_reset_required;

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
  if auth.uid() is null or core.session_verified() then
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

create or replace function public.two_step_recovery_redeem(p_hash text)
returns boolean
language plpgsql
security definer
set search_path = core, public
as $$
declare
  v_setup core.two_step_setup%rowtype;
  v_id uuid;
begin
  if auth.uid() is null then
    return false;
  end if;
  if p_hash !~ '^[0-9a-f]{64}$' then
    return false;
  end if;
  insert into core.two_step_setup (profile_id, forced)
  values (auth.uid(), false)
  on conflict (profile_id) do nothing;
  select * into v_setup
  from core.two_step_setup
  where profile_id = auth.uid()
  for update;
  if v_setup.redeem_locked_until is not null and v_setup.redeem_locked_until > now() then
    raise exception 'app: Too many attempts. Try again later.';
  end if;
  select id into v_id
  from core.recovery_codes
  where profile_id = auth.uid()
    and code_hash = p_hash
    and used_at is null
  limit 1;
  if v_id is null then
    if v_setup.redeem_attempts + 1 >= 5 then
      update core.two_step_setup
      set redeem_attempts = 0,
          redeem_locked_until = now() + interval '15 minutes'
      where profile_id = auth.uid();
    else
      update core.two_step_setup
      set redeem_attempts = redeem_attempts + 1
      where profile_id = auth.uid();
    end if;
    return false;
  end if;
  update core.recovery_codes
  set used_at = now()
  where id = v_id
    and used_at is null;
  update core.two_step_setup
  set redeem_attempts = 0,
      redeem_locked_until = null
  where profile_id = auth.uid();
  insert into core.verified_sessions (session_id, profile_id, method, expires_at)
  values (
    coalesce(auth.jwt()->>'session_id', auth.uid()::text),
    auth.uid(),
    'recovery',
    now() + interval '12 hours'
  )
  on conflict (session_id) do update
    set method = 'recovery',
        profile_id = excluded.profile_id,
        verified_at = now(),
        expires_at = excluded.expires_at;
  return true;
end;
$$;

revoke all on function public.two_step_due() from public, anon;
revoke all on function public.two_step_recovery_redeem(text) from public, anon;
grant execute on function public.two_step_due() to authenticated, service_role;
grant execute on function public.two_step_recovery_redeem(text) to authenticated, service_role;
