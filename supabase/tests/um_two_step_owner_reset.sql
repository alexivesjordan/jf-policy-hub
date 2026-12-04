-- Owner reset of two-step. Raises RESULTS and rolls back.
-- Non-owner, aal1, a missing reason, and a self reset are denied.
-- A success clears the gate data, writes one audit row, and anon cannot call it.

do $$
declare
  v_owner uuid := gen_random_uuid();
  v_other uuid := gen_random_uuid();
  v_admin uuid := gen_random_uuid();
  v_member uuid := gen_random_uuid();
  v_unknown uuid := gen_random_uuid();
  v_session uuid := gen_random_uuid();
  v_ok int := 0;
  v_fail int := 0;
  v_notes text := '';
  v_email text;
  v_count int;
  v_due boolean;
  v_list jsonb;
begin
  insert into auth.users (
    instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
    raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
    confirmation_token, email_change, email_change_token_new, recovery_token
  )
  select '00000000-0000-0000-0000-000000000000', id, 'authenticated', 'authenticated',
         'um-reset-' || id::text || '@jordanfitness.com', '', now(),
         '{"provider":"email","providers":["email"]}'::jsonb, '{}'::jsonb, now() - interval '30 days', now(), '', '', '', ''
  from (values (v_owner), (v_other), (v_admin), (v_member)) as people(id);

  update public.profiles
  set role = 'staff', workspace_role = 'owner', access_granted = true, is_active = true,
      created_at = now() - interval '30 days', first_name = 'Reset', last_name = 'Owner'
  where id = v_owner;
  update public.profiles
  set role = 'staff', workspace_role = 'owner', access_granted = true, is_active = true,
      created_at = now() - interval '30 days', first_name = 'Other', last_name = 'Owner',
      email = 'um-reset-target-' || v_other::text || '@jordanfitness.com'
  where id = v_other;
  update public.profiles
  set role = 'staff', workspace_role = 'admin', access_granted = true, is_active = true,
      created_at = now() - interval '30 days'
  where id = v_admin;
  update public.profiles
  set role = 'staff', workspace_role = 'member', access_granted = true, is_active = true,
      created_at = now() - interval '30 days'
  where id = v_member;

  update core.security_policy set released_at = now() - interval '30 days', enforcement_enabled = true where id = 1;

  insert into core.recovery_codes (profile_id, code_hash)
  values (v_other, repeat('ab', 32));
  insert into core.two_step_setup (profile_id, forced, recovery_confirmed_at)
  values (v_other, true, now());
  insert into core.verified_sessions (session_id, profile_id, method, expires_at)
  values (v_other::text, v_other, 'recovery', now() + interval '12 hours');
  insert into core.trusted_devices (profile_id, device_hash, expires_at)
  values (v_other, '0123456789abcdef', now() + interval '7 days');
  insert into auth.sessions (id, user_id)
  values (v_session, v_other);

  perform set_config('request.jwt.claim.sub', v_admin::text, true);
  perform set_config('request.jwt.claims', json_build_object('sub', v_admin, 'role', 'authenticated', 'aal', 'aal2')::text, true);
  execute 'set local role authenticated';
  begin
    perform public.two_step_owner_reset(v_member, 'Lost their authenticator');
    v_fail := v_fail + 1; v_notes := v_notes || ' admin allowed;';
  exception when others then
    if sqlerrm ilike '%Only an owner%' then v_ok := v_ok + 1; else v_fail := v_fail + 1; v_notes := v_notes || ' admin msg;'; end if;
  end;

  reset role;
  perform set_config('request.jwt.claim.sub', v_owner::text, true);
  perform set_config('request.jwt.claims', json_build_object('sub', v_owner, 'role', 'authenticated', 'aal', 'aal1')::text, true);
  execute 'set local role authenticated';
  begin
    perform public.two_step_owner_reset(v_other, 'Lost their authenticator');
    v_fail := v_fail + 1; v_notes := v_notes || ' aal1 allowed;';
  exception when others then
    if sqlerrm ilike '%authenticator%' then v_ok := v_ok + 1; else v_fail := v_fail + 1; v_notes := v_notes || ' aal1 msg;'; end if;
  end;

  reset role;
  perform set_config('request.jwt.claim.sub', v_owner::text, true);
  perform set_config('request.jwt.claims', json_build_object('sub', v_owner, 'role', 'authenticated', 'aal', 'aal2')::text, true);
  execute 'set local role authenticated';
  begin
    perform public.two_step_owner_reset(v_other, '   ');
    v_fail := v_fail + 1; v_notes := v_notes || ' blank reason;';
  exception when others then
    if sqlerrm ilike '%reason%' then v_ok := v_ok + 1; else v_fail := v_fail + 1; v_notes := v_notes || ' reason msg;'; end if;
  end;
  begin
    perform public.two_step_owner_reset(v_other, 'short');
    v_fail := v_fail + 1; v_notes := v_notes || ' short reason;';
  exception when others then
    if sqlerrm ilike '%reason%' then v_ok := v_ok + 1; else v_fail := v_fail + 1; v_notes := v_notes || ' short msg;'; end if;
  end;
  begin
    perform public.two_step_owner_reset(v_owner, 'Lost their authenticator');
    v_fail := v_fail + 1; v_notes := v_notes || ' self allowed;';
  exception when others then
    if sqlerrm ilike '%own account%' then v_ok := v_ok + 1; else v_fail := v_fail + 1; v_notes := v_notes || ' self msg;'; end if;
  end;
  begin
    perform public.two_step_owner_reset(v_unknown, 'Lost their authenticator');
    v_fail := v_fail + 1; v_notes := v_notes || ' unknown allowed;';
  exception when others then
    if sqlerrm ilike '%not found%' then v_ok := v_ok + 1; else v_fail := v_fail + 1; v_notes := v_notes || ' unknown msg;'; end if;
  end;

  v_email := public.two_step_owner_reset(v_other, 'Lost their authenticator', false)->>'email';
  reset role;
  if v_email like 'um-reset-target-%' and (select count(*) from core.two_step_reset_audit) = 0
     and (select count(*) from core.recovery_codes where profile_id = v_other) = 1 then
    v_ok := v_ok + 2;
  else
    v_fail := v_fail + 2; v_notes := v_notes || ' check wrote;';
  end if;

  perform set_config('request.jwt.claim.sub', v_owner::text, true);
  perform set_config('request.jwt.claims', json_build_object('sub', v_owner, 'role', 'authenticated', 'aal', 'aal2')::text, true);
  execute 'set local role authenticated';
  perform public.two_step_owner_reset(v_other, 'Lost their authenticator');
  reset role;
  if (select count(*) from core.recovery_codes where profile_id = v_other) = 0
     and (select count(*) from core.two_step_setup where profile_id = v_other) = 0
     and (select count(*) from core.verified_sessions where profile_id = v_other) = 0
     and (select count(*) from core.trusted_devices where profile_id = v_other) = 0
     and (select count(*) from auth.sessions where user_id = v_other) = 0
     and (select count(*) from core.two_step_reset_required where profile_id = v_other) = 1 then
    v_ok := v_ok + 1;
  else
    v_fail := v_fail + 1; v_notes := v_notes || ' cleared;';
  end if;

  select count(*) into v_count
  from core.two_step_reset_audit
  where actor_id = v_owner
    and target_id = v_other
    and reason = 'Lost their authenticator'
    and result = 'cleared';
  if v_count = 1 then v_ok := v_ok + 1; else v_fail := v_fail + 1; v_notes := v_notes || ' audit;'; end if;

  perform set_config('request.jwt.claim.sub', v_owner::text, true);
  perform set_config('request.jwt.claims', json_build_object('sub', v_owner, 'role', 'authenticated', 'aal', 'aal2')::text, true);
  execute 'set local role authenticated';
  perform public.two_step_owner_reset(v_other, 'Lost their authenticator');
  reset role;
  if (select count(*) from core.two_step_reset_audit where target_id = v_other) = 2
     and (select count(*) from core.two_step_reset_required where profile_id = v_other) = 1 then
    v_ok := v_ok + 1;
  else
    v_fail := v_fail + 1; v_notes := v_notes || ' retry;';
  end if;

  perform set_config('request.jwt.claim.sub', v_owner::text, true);
  perform set_config('request.jwt.claims', json_build_object('sub', v_owner, 'role', 'authenticated', 'aal', 'aal2')::text, true);
  execute 'set local role authenticated';
  v_list := public.two_step_reset_audit_list();
  if jsonb_array_length(v_list) = 2 and v_list->0->>'target_name' = 'Other Owner' then
    v_ok := v_ok + 1;
  else
    v_fail := v_fail + 1; v_notes := v_notes || ' list;';
  end if;

  reset role;
  perform set_config('request.jwt.claim.sub', v_other::text, true);
  perform set_config('request.jwt.claims', json_build_object('sub', v_other, 'role', 'authenticated', 'aal', 'aal1')::text, true);
  execute 'set local role authenticated';
  v_due := public.two_step_due();
  if v_due = true then v_ok := v_ok + 1; else v_fail := v_fail + 1; v_notes := v_notes || ' hold due;'; end if;
  perform public.two_step_reset_clear();
  v_due := public.two_step_due();
  reset role;
  if v_due = true and (select count(*) from core.two_step_reset_required where profile_id = v_other) = 1 then
    v_ok := v_ok + 1;
  else
    v_fail := v_fail + 1; v_notes := v_notes || ' clear aal1;';
  end if;

  reset role;
  perform set_config('request.jwt.claim.sub', v_other::text, true);
  perform set_config('request.jwt.claims', json_build_object('sub', v_other, 'role', 'authenticated', 'aal', 'aal2')::text, true);
  execute 'set local role authenticated';
  perform public.two_step_reset_clear();
  v_due := public.two_step_due();
  if public.two_step_recovery_redeem(repeat('ab', 32)) = false then v_ok := v_ok + 1; else v_fail := v_fail + 1; v_notes := v_notes || ' redeem;'; end if;
  reset role;
  if v_due = false
     and (select count(*) from core.two_step_reset_required where profile_id = v_other) = 0
     and (select count(*) from core.verified_sessions where profile_id = v_other and method = 'recovery') = 0 then
    v_ok := v_ok + 1;
  else
    v_fail := v_fail + 1; v_notes := v_notes || ' clear aal2;';
  end if;

  reset role;
  perform set_config('request.jwt.claim.sub', v_member::text, true);
  perform set_config('request.jwt.claims', json_build_object('sub', v_member, 'role', 'authenticated', 'aal', 'aal2')::text, true);
  execute 'set local role authenticated';
  begin
    perform public.two_step_reset_audit_list();
    v_fail := v_fail + 1; v_notes := v_notes || ' member list;';
  exception when others then
    if sqlerrm ilike '%owner%' then v_ok := v_ok + 1; else v_fail := v_fail + 1; v_notes := v_notes || ' member list msg;'; end if;
  end;
  select count(*) into v_count from core.two_step_reset_audit;
  if v_count = 0 then v_ok := v_ok + 1; else v_fail := v_fail + 1; v_notes := v_notes || ' member read;'; end if;
  begin
    update core.two_step_reset_audit set reason = 'changed where this is long enough';
    v_fail := v_fail + 1; v_notes := v_notes || ' member update;';
  exception when others then
    if sqlerrm ilike '%immutable%' or sqlerrm ilike '%permission%' or sqlerrm ilike '%privilege%' then
      v_ok := v_ok + 1;
    else
      v_fail := v_fail + 1; v_notes := v_notes || ' member update msg;';
    end if;
  end;

  reset role;
  begin
    update core.two_step_reset_audit set reason = 'changed where this is long enough';
    v_fail := v_fail + 1; v_notes := v_notes || ' owner update;';
  exception when others then
    if sqlerrm ilike '%immutable%' then v_ok := v_ok + 1; else v_fail := v_fail + 1; v_notes := v_notes || ' update msg;'; end if;
  end;
  begin
    delete from core.two_step_reset_audit;
    v_fail := v_fail + 1; v_notes := v_notes || ' delete;';
  exception when others then
    if sqlerrm ilike '%immutable%' then v_ok := v_ok + 1; else v_fail := v_fail + 1; v_notes := v_notes || ' delete msg;'; end if;
  end;

  begin
    execute 'set local role anon';
    perform public.two_step_owner_reset(v_other, 'Lost their authenticator');
    v_fail := v_fail + 1; v_notes := v_notes || ' anon call;';
  exception when insufficient_privilege then
    v_ok := v_ok + 1;
  end;

  reset role;
  begin
    execute 'set local role anon';
    perform 1 from core.two_step_reset_audit;
    v_fail := v_fail + 1; v_notes := v_notes || ' anon read;';
  exception when insufficient_privilege then
    v_ok := v_ok + 1;
  end;

  reset role;
  if has_function_privilege('anon', 'public.two_step_owner_reset(uuid, text, boolean)', 'execute') then
    v_fail := v_fail + 1; v_notes := v_notes || ' anon grant;';
  else
    v_ok := v_ok + 1;
  end if;
  if has_function_privilege('authenticated', 'public.two_step_owner_reset(uuid, text, boolean)', 'execute')
     and has_function_privilege('service_role', 'public.two_step_owner_reset(uuid, text, boolean)', 'execute') then
    v_ok := v_ok + 1;
  else
    v_fail := v_fail + 1; v_notes := v_notes || ' grants;';
  end if;

  raise exception 'RESULTS ok=% fail=% %', v_ok, v_fail, v_notes;
end
$$;
