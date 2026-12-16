-- Customer VAT and EORI. The block always raises RESULTS and rolls back.
-- Run after 20261216110000, as a role that can insert auth.users.

do $$
declare
  v_edit uuid := gen_random_uuid();
  v_view uuid := gen_random_uuid();
  v_none uuid := gen_random_uuid();
  v_customer text := 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1';
  v_ok integer := 0;
  v_fail integer := 0;
  v_notes text := '';
  v_count integer;
  v_by uuid;
begin
  perform set_config('orbit.profile_sync', 'on', true);

  insert into auth.users (
    instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
    raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
    confirmation_token, email_change, email_change_token_new, recovery_token
  ) values
    ('00000000-0000-0000-0000-000000000000', v_edit, 'authenticated', 'authenticated',
     'trade-edit-' || v_edit::text || '@jordanfitness.com', '', now(),
     '{"provider":"email","providers":["email"]}'::jsonb, '{"full_name":"Trade Edit"}'::jsonb, now(), now(), '', '', '', ''),
    ('00000000-0000-0000-0000-000000000000', v_view, 'authenticated', 'authenticated',
     'trade-view-' || v_view::text || '@jordanfitness.com', '', now(),
     '{"provider":"email","providers":["email"]}'::jsonb, '{"full_name":"Trade View"}'::jsonb, now(), now(), '', '', '', ''),
    ('00000000-0000-0000-0000-000000000000', v_none, 'authenticated', 'authenticated',
     'trade-none-' || v_none::text || '@jordanfitness.com', '', now(),
     '{"provider":"email","providers":["email"]}'::jsonb, '{"full_name":"Trade None"}'::jsonb, now(), now(), '', '', '', '');

  update public.profiles
  set role = 'staff', workspace_role = 'member', access_granted = true, is_active = true,
      team_member_type = 'not_field_engineer'
  where id in (v_edit, v_view, v_none);

  perform private.replace_pulse_grants(v_edit, '{"people":"none","service":"none","supply":"none","operations":"none","sales":"none","finance":"none","logistics":"edit"}'::jsonb);
  perform private.replace_pulse_grants(v_view, '{"people":"none","service":"none","supply":"none","operations":"none","sales":"none","finance":"none","logistics":"view"}'::jsonb);
  perform private.replace_pulse_grants(v_none, '{"people":"none","service":"none","supply":"none","operations":"none","sales":"none","finance":"none","logistics":"none"}'::jsonb);

  perform set_config('request.jwt.claim.sub', v_edit::text, true);
  perform set_config('request.jwt.claims', json_build_object('sub', v_edit, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
  insert into logistics.customer_trade_details (cin7_customer_id, customer_name, vat_number, eori_number)
  values (v_customer, 'Holohan Fitness ULC', 'IE3638889AH', 'IE3638889AH');
  if found then v_ok := v_ok + 1; else v_fail := v_fail + 1; v_notes := v_notes || ' edit insert failed;'; end if;

  select updated_by into v_by from logistics.customer_trade_details where cin7_customer_id = v_customer;
  if v_by = v_edit then v_ok := v_ok + 1; else v_fail := v_fail + 1; v_notes := v_notes || ' updated_by not editor;'; end if;

  update logistics.customer_trade_details set eori_number = 'IE3638889AH001' where cin7_customer_id = v_customer;
  if found then v_ok := v_ok + 1; else v_fail := v_fail + 1; v_notes := v_notes || ' edit update failed;'; end if;

  reset role;
  perform set_config('request.jwt.claim.sub', v_view::text, true);
  perform set_config('request.jwt.claims', json_build_object('sub', v_view, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
  select count(*) into v_count from logistics.customer_trade_details where cin7_customer_id = v_customer;
  if v_count = 1 then v_ok := v_ok + 1; else v_fail := v_fail + 1; v_notes := v_notes || ' view cannot read;'; end if;
  begin
    insert into logistics.customer_trade_details (cin7_customer_id, customer_name, vat_number)
    values ('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb1', 'Other Gym', 'IE1');
    v_fail := v_fail + 1;
    v_notes := v_notes || ' view inserted;';
  exception when insufficient_privilege or check_violation or others then
    if sqlerrm ilike '%row-level security%' or sqlerrm ilike '%permission denied%' then
      v_ok := v_ok + 1;
    else
      v_fail := v_fail + 1;
      v_notes := v_notes || ' view insert unexpected: ' || sqlerrm || ';';
    end if;
  end;

  reset role;
  perform set_config('request.jwt.claim.sub', v_none::text, true);
  perform set_config('request.jwt.claims', json_build_object('sub', v_none, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
  select count(*) into v_count from logistics.customer_trade_details;
  if v_count = 0 then v_ok := v_ok + 1; else v_fail := v_fail + 1; v_notes := v_notes || ' logistics none can read;'; end if;

  reset role;
  begin
    execute 'set local role anon';
    perform 1 from logistics.customer_trade_details;
    v_fail := v_fail + 1;
    v_notes := v_notes || ' anon read the table;';
  exception when insufficient_privilege then
    v_ok := v_ok + 1;
  end;

  raise exception 'RESULTS: passed=% failed=% %', v_ok, v_fail, v_notes;
end $$;
