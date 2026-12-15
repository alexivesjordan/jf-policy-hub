-- Role and line manager. Raises RESULTS and rolls back. Last TEST run: ok=12 fail=0.
-- A second owner named Nik Elphik is created only inside this transaction.
-- Run on TEST after 20261215170000_workspace_role_manager.sql. Not production.

do $$
declare
  v_owner uuid := gen_random_uuid();
  v_nik uuid := gen_random_uuid();
  v_admin uuid := gen_random_uuid();
  v_member uuid := gen_random_uuid();
  v_dup uuid := gen_random_uuid();
  v_role text;
  v_legacy text;
  v_manager uuid;
  v_level text;
  v_grant text;
  v_deleted timestamptz;
  v_ok int := 0;
  v_fail int := 0;
  v_notes text := '';
  v_mode text;
  v_config text;
begin
  if not has_function_privilege('anon', 'public.workspace_set_role(uuid, text, uuid)', 'execute')
     and not has_function_privilege('anon', 'public.workspace_people()', 'execute')
     and not has_function_privilege('anon', 'public.guard_profile_role()', 'execute')
     and has_function_privilege('authenticated', 'public.workspace_set_role(uuid, text, uuid)', 'execute')
     and not exists (
       select 1
       from pg_proc fn
       join lateral aclexplode(coalesce(fn.proacl, acldefault('f', fn.proowner))) acl on true
       where fn.oid in (
         'public.workspace_set_role(uuid, text, uuid)'::regprocedure,
         'public.workspace_people()'::regprocedure,
         'public.guard_profile_role()'::regprocedure
       )
         and acl.grantee = 0
         and acl.privilege_type = 'EXECUTE'
     )
  then
    v_ok := v_ok + 1;
  else
    v_fail := v_fail + 1;
    v_notes := v_notes || ' grants;';
  end if;

  select proconfig::text into v_config
  from pg_proc
  where oid = 'public.workspace_set_role(uuid, text, uuid)'::regprocedure;
  if v_config like '%search_path=public%' then
    v_ok := v_ok + 1;
  else
    v_fail := v_fail + 1;
    v_notes := v_notes || ' path;';
  end if;

  insert into auth.users (
    instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
    raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
    confirmation_token, email_change, email_change_token_new, recovery_token
  )
  select '00000000-0000-0000-0000-000000000000', id, 'authenticated', 'authenticated',
         email, '', now(),
         '{"provider":"email","providers":["email"]}'::jsonb,
         jsonb_build_object('full_name', full_name),
         now(), now(), '', '', '', ''
  from (values
    (v_owner, 'role-owner-' || v_owner::text || '@jordanfitness.com', 'Test Owner'),
    (v_nik, 'role-nik-' || v_nik::text || '@jordanfitness.com', 'Nik Elphik'),
    (v_admin, 'role-admin-' || v_admin::text || '@jordanfitness.com', 'Test Admin'),
    (v_member, 'role-member-' || v_member::text || '@jordanfitness.com', 'Test Member'),
    (v_dup, 'role-dup-' || v_dup::text || '@jordanfitness.com', 'Dup User')
  ) as people(id, email, full_name);

  update public.profiles
  set role = 'admin', workspace_role = 'owner', access_granted = true, is_active = true
  where id = v_owner;
  update public.profiles
  set role = 'admin', workspace_role = 'owner', access_granted = true, is_active = true,
      first_name = 'Nik', last_name = 'Elphik'
  where id = v_nik;
  update public.profiles
  set role = 'admin', workspace_role = 'admin', access_granted = true, is_active = true
  where id = v_admin;
  update public.profiles
  set role = 'staff', workspace_role = 'member', access_granted = true, is_active = true
  where id in (v_member, v_dup);

  insert into public.pulse_grants (profile_id, module_id, level, source)
  values (v_nik, 'people', 'view', 'direct')
  on conflict (profile_id, module_id) do update set level = excluded.level;

  if public.workspace_level(v_nik, 'people') = 'edit'
     and public.workspace_level(v_nik, 'sales') = 'edit'
  then
    v_ok := v_ok + 1;
  else
    v_fail := v_fail + 1;
    v_notes := v_notes || ' owner still full;';
  end if;

  perform set_config('request.jwt.claim.sub', v_member::text, true);
  perform set_config('request.jwt.claim.role', 'authenticated', true);
  perform set_config('request.jwt.claims', json_build_object('sub', v_member, 'role', 'authenticated')::text, true);
  begin
    perform public.workspace_set_role(v_dup, 'manager', null);
    v_fail := v_fail + 1;
    v_notes := v_notes || ' member changed a role;';
  exception when others then
    if sqlerrm ilike '%Only an owner can change a role%' then v_ok := v_ok + 1;
    else v_fail := v_fail + 1; v_notes := v_notes || ' member text;'; end if;
  end;

  perform set_config('request.jwt.claim.sub', v_admin::text, true);
  perform set_config('request.jwt.claims', json_build_object('sub', v_admin, 'role', 'authenticated')::text, true);
  begin
    perform public.workspace_set_role(v_dup, 'manager', null);
    v_fail := v_fail + 1;
    v_notes := v_notes || ' admin changed a role;';
  exception when others then
    if sqlerrm ilike '%Only an owner can change a role%' then v_ok := v_ok + 1;
    else v_fail := v_fail + 1; v_notes := v_notes || ' admin text;'; end if;
  end;

  perform set_config('request.jwt.claim.sub', v_owner::text, true);
  perform set_config('request.jwt.claims', json_build_object('sub', v_owner, 'role', 'authenticated')::text, true);

  perform public.workspace_set_role(v_nik, 'member', v_member);

  select workspace_role, role, manager_id
    into v_role, v_legacy, v_manager
  from public.profiles where id = v_nik;

  select level into v_grant from public.pulse_grants where profile_id = v_nik and module_id = 'people';
  v_level := public.workspace_level(v_nik, 'people');

  if v_role = 'member' and v_legacy = 'staff' and v_manager = v_member
     and v_grant = 'view' and v_level = 'view'
     and public.workspace_level(v_nik, 'sales') = 'none'
  then
    v_ok := v_ok + 1;
  else
    v_fail := v_fail + 1;
    v_notes := v_notes || ' nik demote ' || coalesce(v_role, '') || '/' || coalesce(v_legacy, '') || '/' || coalesce(v_level, '') || ';';
  end if;

  begin
    perform public.workspace_set_role(v_member, 'member', v_member);
    v_fail := v_fail + 1;
    v_notes := v_notes || ' self manager;';
  exception when others then
    if sqlerrm ilike '%own manager%' then v_ok := v_ok + 1;
    else v_fail := v_fail + 1; v_notes := v_notes || ' self text;'; end if;
  end;

  perform public.workspace_set_role(v_member, 'manager', v_owner);
  select workspace_role, manager_id into v_role, v_manager from public.profiles where id = v_member;
  if v_role = 'manager' and v_manager = v_owner
     and public.workspace_level(v_member, 'people') = 'none'
  then
    v_ok := v_ok + 1;
  else
    v_fail := v_fail + 1;
    v_notes := v_notes || ' manager grant;';
  end if;

  insert into public.module_access (profile_id, module_id, enabled, access_level)
  values (v_member, 'people', true, 'view')
  on conflict (profile_id, module_id) do update set enabled = true, access_level = excluded.access_level;

  perform set_config('orbit.profile_sync', 'off', true);
  perform set_config('request.jwt.claim.sub', v_member::text, true);
  perform set_config('request.jwt.claims', json_build_object('sub', v_member, 'role', 'authenticated')::text, true);
  begin
    execute 'set local role authenticated';
    update public.profiles set workspace_role = 'owner' where id = v_member;
    v_fail := v_fail + 1;
    v_notes := v_notes || ' direct role;';
  exception when others then
    if sqlerrm ilike '%Only an owner can change a role%' then v_ok := v_ok + 1;
    else v_fail := v_fail + 1; v_notes := v_notes || ' direct text ' || sqlerrm || ';'; end if;
  end;
  reset role;

  perform set_config('request.jwt.claim.sub', v_owner::text, true);
  perform set_config('request.jwt.claims', json_build_object('sub', v_owner, 'role', 'authenticated')::text, true);

  update public.profiles
  set is_active = false
  where workspace_role = 'owner'
    and is_active
    and deleted_at is null
    and id <> v_owner;

  begin
    perform public.workspace_set_role(v_owner, 'member', null);
    v_fail := v_fail + 1;
    v_notes := v_notes || ' last owner removed;';
  exception when others then
    if sqlerrm ilike '%last owner%' then v_ok := v_ok + 1;
    else v_fail := v_fail + 1; v_notes := v_notes || ' last owner text;'; end if;
  end;

  begin
    perform public.admin_delete_user(v_owner);
    v_fail := v_fail + 1;
    v_notes := v_notes || ' deleted self;';
  exception when others then
    if sqlerrm ilike '%cannot delete yourself%' then v_ok := v_ok + 1;
    else v_fail := v_fail + 1; v_notes := v_notes || ' self delete text;'; end if;
  end;

  select public.admin_delete_user(v_dup)->>'mode' into v_mode;
  select deleted_at into v_deleted from public.profiles where id = v_dup;
  if v_deleted is not null and v_mode in ('soft', 'hard') then
    v_ok := v_ok + 1;
  else
    v_fail := v_fail + 1;
    v_notes := v_notes || ' delete dup;';
  end if;

  perform set_config('request.jwt.claim.sub', '', true);
  perform set_config('request.jwt.claim.role', '', true);
  perform set_config('request.jwt.claims', '', true);

  raise exception 'RESULTS ok=% fail=% %', v_ok, v_fail, v_notes;
end
$$;
