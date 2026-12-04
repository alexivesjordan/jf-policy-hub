-- Rolls back 20261204143000_two_step_recovery.sql.
-- Destructive: deletes recovery-code hashes and recovery verified sessions.
-- Does not delete authenticator factors, profiles, or trusted devices.
-- Do not run on production unless Alex is reversing this release.

delete from core.verified_sessions where method = 'recovery';

alter table core.verified_sessions drop constraint if exists verified_sessions_method_check;

do $$
declare
  v_name text;
begin
  select con.conname into v_name
  from pg_constraint con
  join pg_class rel on rel.oid = con.conrelid
  join pg_namespace nsp on nsp.oid = rel.relnamespace
  where nsp.nspname = 'core'
    and rel.relname = 'verified_sessions'
    and con.contype = 'c'
    and pg_get_constraintdef(con.oid) ilike '%method%';
  if v_name is not null then
    execute format('alter table core.verified_sessions drop constraint %I', v_name);
  end if;
end $$;

alter table core.verified_sessions
  add constraint verified_sessions_method_check
  check (method in ('totp', 'email'));

drop function if exists public.two_step_setup_open();
drop function if exists public.two_step_recovery_status();
drop function if exists public.two_step_recovery_store(text[]);
drop function if exists public.two_step_recovery_confirm();
drop function if exists public.two_step_recovery_redeem(text);

drop table if exists core.recovery_codes;
drop table if exists core.two_step_setup;

create or replace function public.trust_device(p_hash text)
returns void
language plpgsql
security definer
set search_path = core, public
as $$
begin
  if auth.uid() is null or length(coalesce(p_hash, '')) < 16 then
    raise exception 'app: That device was not recognised.';
  end if;
  insert into core.trusted_devices (profile_id, device_hash, expires_at)
  values (auth.uid(), p_hash, now() + interval '7 days');
end;
$$;

revoke all on function public.trust_device(text) from public, anon;
grant execute on function public.trust_device(text) to authenticated, service_role;
