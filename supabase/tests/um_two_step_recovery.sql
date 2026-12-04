-- Recovery codes and the setup ack. Raises RESULTS and rolls back with the runner.
-- A stored code does not raise aal2. Five wrong hashes lock redeem.
-- A due session cannot trust a device. An owner who is not due still can.

do $$
declare
  v_admin uuid := gen_random_uuid();
  v_owner uuid := gen_random_uuid();
  v_ok int := 0;
  v_fail int := 0;
  v_notes text := '';
  v_hash text;
  v_other text := '';
  v_i int;
  v_hashes text[] := array[]::text[];
  v_status jsonb;
  v_open boolean;
  v_due boolean;
begin
  insert into auth.users (
    instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
    raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
    confirmation_token, email_change, email_change_token_new, recovery_token
  )
  select '00000000-0000-0000-0000-000000000000', id, 'authenticated', 'authenticated',
         'um-recovery-' || id::text || '@jordanfitness.com', '', now(),
         '{"provider":"email","providers":["email"]}'::jsonb, '{}'::jsonb, now(), now(), '', '', '', ''
  from (values (v_admin), (v_owner)) as people(id);

  update public.profiles
  set role = 'staff', workspace_role = 'admin', access_granted = true, is_active = true, created_at = now() - interval '30 days'
  where id = v_admin;
  update public.profiles
  set role = 'staff', workspace_role = 'owner', access_granted = true, is_active = true, created_at = now() - interval '30 days'
  where id = v_owner;

  update core.security_policy set released_at = now() - interval '30 days', enforcement_enabled = true where id = 1;

  for v_i in 1..8 loop
    v_hashes := v_hashes || core.code_hash('CODECODECODE' || v_i::text);
  end loop;
  v_other := core.code_hash('WRONGCODEWRONG');

  perform set_config('request.jwt.claim.sub', v_admin::text, true);
  perform set_config('request.jwt.claims', json_build_object('sub', v_admin, 'role', 'authenticated', 'aal', 'aal1', 'session_id', v_admin)::text, true);
  execute 'set local role authenticated';

  v_due := public.two_step_due();
  if v_due = true then v_ok := v_ok + 1; else v_fail := v_fail + 1; v_notes := v_notes || ' admin due;'; end if;
  v_open := public.two_step_setup_open();
  v_status := public.two_step_recovery_status();
  if v_open = true and (v_status->>'pending') = 'true' then
    v_ok := v_ok + 1;
  else
    v_fail := v_fail + 1; v_notes := v_notes || ' open;';
  end if;

  begin
    perform public.trust_device('0123456789abcdef');
    v_fail := v_fail + 1; v_notes := v_notes || ' trust while due;';
  exception when others then
    if sqlerrm ilike '%Finish two-step%' then v_ok := v_ok + 1; else v_fail := v_fail + 1; v_notes := v_notes || ' trust message;'; end if;
  end;

  begin
    perform public.two_step_recovery_store(array['abc']);
    v_fail := v_fail + 1; v_notes := v_notes || ' store aal1;';
  exception when others then
    if sqlerrm ilike '%authenticator%' then v_ok := v_ok + 1; else v_fail := v_fail + 1; v_notes := v_notes || ' store aal1 message;'; end if;
  end;

  reset role;
  perform set_config('request.jwt.claim.sub', v_admin::text, true);
  perform set_config('request.jwt.claims', json_build_object('sub', v_admin, 'role', 'authenticated', 'aal', 'aal2', 'session_id', v_admin)::text, true);
  execute 'set local role authenticated';

  perform public.two_step_recovery_store(v_hashes);
  v_status := public.two_step_recovery_status();
  if (v_status->>'stored') = 'true' and (v_status->>'remaining') = '8' then v_ok := v_ok + 1; else v_fail := v_fail + 1; v_notes := v_notes || ' stored;'; end if;

  begin
    perform public.two_step_recovery_store(v_hashes);
    v_fail := v_fail + 1; v_notes := v_notes || ' second store;';
  exception when others then
    if sqlerrm ilike '%already saved%' then v_ok := v_ok + 1; else v_fail := v_fail + 1; v_notes := v_notes || ' second store message;'; end if;
  end;

  perform public.two_step_recovery_confirm();
  if public.two_step_recovery_status()->>'pending' = 'false' then v_ok := v_ok + 1; else v_fail := v_fail + 1; v_notes := v_notes || ' confirm;'; end if;

  reset role;
  perform set_config('request.jwt.claim.sub', v_admin::text, true);
  perform set_config('request.jwt.claims', json_build_object('sub', v_admin, 'role', 'authenticated', 'aal', 'aal1', 'session_id', v_admin)::text, true);
  execute 'set local role authenticated';

  for v_i in 1..5 loop
    if public.two_step_recovery_redeem(v_other) = false then v_ok := v_ok + 1; else v_fail := v_fail + 1; v_notes := v_notes || ' wrong ' || v_i::text || ';'; end if;
  end loop;
  begin
    perform public.two_step_recovery_redeem(v_other);
    v_fail := v_fail + 1; v_notes := v_notes || ' lock;';
  exception when others then
    if sqlerrm ilike '%Too many%' then v_ok := v_ok + 1; else v_fail := v_fail + 1; v_notes := v_notes || ' lock message;'; end if;
  end;

  reset role;
  update core.two_step_setup set redeem_attempts = 0, redeem_locked_until = null where profile_id = v_admin;
  perform set_config('request.jwt.claim.sub', v_admin::text, true);
  perform set_config('request.jwt.claims', json_build_object('sub', v_admin, 'role', 'authenticated', 'aal', 'aal1', 'session_id', v_admin)::text, true);
  execute 'set local role authenticated';

  v_hash := v_hashes[1];
  v_due := public.two_step_recovery_redeem(v_hash);
  v_status := public.two_step_recovery_status();
  if v_due = true
     and public.two_step_due() = false
     and hr.aal_ok() = false
     and (v_status->>'remaining') = '7' then
    v_ok := v_ok + 1;
  else
    v_fail := v_fail + 1; v_notes := v_notes || ' redeem;';
  end if;
  if public.two_step_recovery_redeem(v_hash) = false then v_ok := v_ok + 1; else v_fail := v_fail + 1; v_notes := v_notes || ' reuse;'; end if;

  perform public.trust_device('0123456789abcdef');
  if public.device_trusted('0123456789abcdef') = true then v_ok := v_ok + 1; else v_fail := v_fail + 1; v_notes := v_notes || ' trust after;'; end if;

  reset role;
  perform set_config('request.jwt.claim.sub', v_owner::text, true);
  perform set_config('request.jwt.claims', json_build_object('sub', v_owner, 'role', 'authenticated', 'aal', 'aal1')::text, true);
  execute 'set local role authenticated';
  if public.two_step_due() = false then
    perform public.trust_device('fedcba9876543210');
    if public.device_trusted('fedcba9876543210') = true then v_ok := v_ok + 1; else v_fail := v_fail + 1; v_notes := v_notes || ' owner trust;'; end if;
  else
    v_fail := v_fail + 1; v_notes := v_notes || ' owner due;';
  end if;

  reset role;
  begin
    execute 'set local role anon';
    perform public.two_step_recovery_status();
    v_fail := v_fail + 1; v_notes := v_notes || ' anon;';
  exception when insufficient_privilege then
    v_ok := v_ok + 1;
  end;

  raise exception 'RESULTS ok=% fail=% %', v_ok, v_fail, v_notes;
end
$$;
