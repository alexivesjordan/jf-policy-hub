-- Recovery-code ack for the two-step wizard, and a hashed fallback when
-- Supabase Auth recovery codes are not enabled. New file only.
-- Do not apply to production. Alex applies this.
--
-- Forward changes add tables and replace trust_device so a due session
-- cannot mark a browser trusted. No existing rows are deleted.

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
  check (method in ('totp', 'email', 'recovery'));

create table core.two_step_setup (
  profile_id uuid primary key references public.profiles (id) on delete cascade,
  forced boolean not null default false,
  opened_at timestamptz not null default now(),
  recovery_confirmed_at timestamptz,
  redeem_attempts integer not null default 0 check (redeem_attempts >= 0),
  redeem_locked_until timestamptz
);

create table core.recovery_codes (
  id uuid primary key default gen_random_uuid(),
  profile_id uuid not null references public.profiles (id) on delete cascade,
  code_hash text not null,
  created_at timestamptz not null default now(),
  used_at timestamptz,
  unique (profile_id, code_hash)
);

create index recovery_codes_profile_unused_idx
  on core.recovery_codes (profile_id)
  where used_at is null;

alter table core.two_step_setup enable row level security;
alter table core.two_step_setup force row level security;
alter table core.recovery_codes enable row level security;
alter table core.recovery_codes force row level security;

revoke all on table core.two_step_setup from public, anon, authenticated;
revoke all on table core.recovery_codes from public, anon, authenticated;

create or replace function public.two_step_setup_open()
returns boolean
language plpgsql
security definer
set search_path = core, public
as $$
begin
  if auth.uid() is null then
    raise exception 'app: Sign in first.';
  end if;
  insert into core.two_step_setup (profile_id, forced)
  values (auth.uid(), true)
  on conflict (profile_id) do update
    set forced = true
    where core.two_step_setup.recovery_confirmed_at is null;
  return exists (
    select 1
    from core.two_step_setup
    where profile_id = auth.uid()
      and forced
      and recovery_confirmed_at is null
  );
end;
$$;

create or replace function public.two_step_recovery_status()
returns jsonb
language sql
stable
security definer
set search_path = core, public
as $$
  select jsonb_build_object(
    'pending', exists (
      select 1
      from core.two_step_setup
      where profile_id = auth.uid()
        and forced
        and recovery_confirmed_at is null
    ),
    'stored', exists (
      select 1
      from core.recovery_codes
      where profile_id = auth.uid()
    ),
    'remaining', (
      select count(*)
      from core.recovery_codes
      where profile_id = auth.uid()
        and used_at is null
    )
  );
$$;

create or replace function public.two_step_recovery_store(p_hashes text[])
returns void
language plpgsql
security definer
set search_path = core, public
as $$
declare
  v_hash text;
  v_count integer;
begin
  if auth.uid() is null then
    raise exception 'app: Sign in first.';
  end if;
  if coalesce(auth.jwt()->>'aal', '') is distinct from 'aal2' then
    raise exception 'app: Finish the authenticator step first.';
  end if;
  if exists (
    select 1 from core.recovery_codes where profile_id = auth.uid()
  ) then
    raise exception 'app: Recovery codes are already saved.';
  end if;
  v_count := coalesce(cardinality(p_hashes), 0);
  if v_count < 8 or v_count > 10 then
    raise exception 'app: Those codes could not be saved.';
  end if;
  foreach v_hash in array p_hashes loop
    if v_hash !~ '^[0-9a-f]{64}$' then
      raise exception 'app: Those codes could not be saved.';
    end if;
  end loop;
  if (select count(distinct h) from unnest(p_hashes) as h) <> v_count then
    raise exception 'app: Those codes could not be saved.';
  end if;
  insert into core.recovery_codes (profile_id, code_hash)
  select auth.uid(), h
  from unnest(p_hashes) as h;
end;
$$;

create or replace function public.two_step_recovery_confirm()
returns void
language plpgsql
security definer
set search_path = core, public
as $$
begin
  if auth.uid() is null then
    raise exception 'app: Sign in first.';
  end if;
  insert into core.two_step_setup (profile_id, forced, recovery_confirmed_at)
  values (auth.uid(), false, now())
  on conflict (profile_id) do update
    set recovery_confirmed_at = coalesce(core.two_step_setup.recovery_confirmed_at, now());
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
  if public.two_step_due() then
    raise exception 'app: Finish two-step first.';
  end if;
  insert into core.trusted_devices (profile_id, device_hash, expires_at)
  values (auth.uid(), p_hash, now() + interval '7 days');
end;
$$;

revoke all on function public.two_step_setup_open() from public, anon;
revoke all on function public.two_step_recovery_status() from public, anon;
revoke all on function public.two_step_recovery_store(text[]) from public, anon;
revoke all on function public.two_step_recovery_confirm() from public, anon;
revoke all on function public.two_step_recovery_redeem(text) from public, anon;
revoke all on function public.trust_device(text) from public, anon;

grant execute on function public.two_step_setup_open() to authenticated, service_role;
grant execute on function public.two_step_recovery_status() to authenticated, service_role;
grant execute on function public.two_step_recovery_store(text[]) to authenticated, service_role;
grant execute on function public.two_step_recovery_confirm() to authenticated, service_role;
grant execute on function public.two_step_recovery_redeem(text) to authenticated, service_role;
grant execute on function public.trust_device(text) to authenticated, service_role;
