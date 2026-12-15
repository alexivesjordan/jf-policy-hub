-- Access answers follow install-quote visibility.
-- Impersonates with request.jwt.claims. Raises RESULTS and rolls back.
-- Run on TEST only. Not for production.

do $$
declare
  v_owner uuid := gen_random_uuid();
  v_other uuid := gen_random_uuid();
  v_none uuid := gen_random_uuid();
  v_quote uuid;
  v_seen jsonb;
  v_owner_rows integer;
  v_other_rows integer;
  v_answer_rows integer;
  v_order_rows integer;
  v_ok integer := 0;
  v_fail integer := 0;
  v_notes text := '';
  v_answers jsonb := jsonb_build_object(
    'groundFloor', 'no',
    'floorLevel', 2,
    'steps', 12,
    'equipmentLift', 'yes',
    'parking', 'yes',
    'distance', '40 m',
    'paid', 'yes',
    'parkingNotes', 'Height barrier',
    'accessPoint', 'single_door',
    'otherMode', 'text',
    'otherText', 'Timed access',
    'kitBolted', 'yes'
  );
begin
  perform set_config('orbit.profile_sync', 'on', true);
  insert into auth.users (
    instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
    raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
    confirmation_token, email_change, email_change_token_new, recovery_token
  )
  select '00000000-0000-0000-0000-000000000000', id, 'authenticated', 'authenticated',
         'quote-access-' || id::text || '@example.com', '', now(),
         '{"provider":"email","providers":["email"]}'::jsonb, '{}'::jsonb, now(), now(), '', '', '', ''
  from (values (v_owner), (v_other), (v_none)) as people(id);

  update public.profiles
  set role = 'staff', workspace_role = 'member', access_mode = 'custom', access_granted = true, is_active = true
  where id in (v_owner, v_other, v_none);

  update public.module_access
  set access_level = 'edit', enabled = true
  where profile_id in (v_owner, v_other) and module_id = 'sales';
  update public.module_access
  set access_level = 'none', enabled = false
  where profile_id = v_none and module_id = 'sales';
  insert into public.pulse_grants (profile_id, module_id, level)
  values (v_owner, 'sales', 'edit'), (v_other, 'sales', 'edit')
  on conflict (profile_id, module_id) do update set level = excluded.level;

  perform set_config('request.jwt.claim.sub', v_owner::text, true);
  perform set_config('request.jwt.claims', json_build_object('sub', v_owner, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';

  begin
    perform public.install_save_quote('QA-ACCESS-1', jsonb_build_object('customerName', 'Sam Jones'));
    v_fail := v_fail + 1;
    v_notes := v_notes || ' save without answers succeeded;';
  exception when others then
    if sqlerrm ilike '%access questions%' then
      v_ok := v_ok + 1;
    else
      v_fail := v_fail + 1;
      v_notes := v_notes || ' save without answers: ' || sqlerrm || ';';
    end if;
  end;

  v_quote := public.install_save_quote(
    'QA-ACCESS-1',
    jsonb_build_object('customerName', 'Sam Jones', 'accessAnswers', v_answers)
  );
  if v_quote is not null then
    v_ok := v_ok + 1;
  else
    v_fail := v_fail + 1;
    v_notes := v_notes || ' save with answers returned null;';
  end if;

  v_seen := public.install_quote_access('QA-ACCESS-1');
  if v_seen->'answers' = v_answers and v_seen->>'customerName' = 'Sam Jones' then
    v_ok := v_ok + 1;
  else
    v_fail := v_fail + 1;
    v_notes := v_notes || ' owner read ' || coalesce(v_seen::text, 'null') || ';';
  end if;

  perform set_config('request.jwt.claim.sub', v_other::text, true);
  perform set_config('request.jwt.claims', json_build_object('sub', v_other, 'role', 'authenticated')::text, true);
  v_seen := public.install_quote_access('QA-ACCESS-1');
  if v_seen is null then
    v_ok := v_ok + 1;
  else
    v_fail := v_fail + 1;
    v_notes := v_notes || ' other rep saw ' || v_seen::text || ';';
  end if;

  perform set_config('request.jwt.claim.sub', v_none::text, true);
  perform set_config('request.jwt.claims', json_build_object('sub', v_none, 'role', 'authenticated')::text, true);
  begin
    perform public.install_quote_access('QA-ACCESS-1');
    v_fail := v_fail + 1;
    v_notes := v_notes || ' user without sales could read;';
  exception when others then
    if sqlerrm ilike '%cannot see install quotes%' then
      v_ok := v_ok + 1;
    else
      v_fail := v_fail + 1;
      v_notes := v_notes || ' no-sales: ' || sqlerrm || ';';
    end if;
  end;

  reset role;
  grant select (order_number, access_answers) on ops.install_quotes to authenticated;
  perform set_config('request.jwt.claim.sub', v_owner::text, true);
  perform set_config('request.jwt.claims', json_build_object('sub', v_owner, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
  select count(*) into v_order_rows from ops.install_quotes;
  select count(*) into v_answer_rows from ops.install_quotes where access_answers is not null;
  if v_order_rows = 0 and v_answer_rows = 0 then
    v_ok := v_ok + 1;
  else
    v_fail := v_fail + 1;
    v_notes := v_notes || ' rls rows order=' || v_order_rows::text || ' answers=' || v_answer_rows::text || ';';
  end if;

  reset role;
  select count(*) into v_owner_rows
  from ops.install_quotes
  where id = v_quote
    and access_answers = v_answers
    and payload->>'customerName' = 'Sam Jones';
  select count(*) into v_other_rows from ops.install_quotes where order_number = 'QA-ACCESS-1';
  if v_owner_rows = 1 and v_other_rows = 1 then
    v_ok := v_ok + 1;
  else
    v_fail := v_fail + 1;
    v_notes := v_notes || ' stored ' || v_owner_rows::text || '/' || v_other_rows::text || ';';
  end if;

  raise exception 'RESULTS ok=% fail=% %', v_ok, v_fail, v_notes;
end
$$;
