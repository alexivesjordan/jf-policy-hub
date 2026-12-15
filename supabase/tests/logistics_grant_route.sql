-- Logistics grant checks. The block always raises RESULTS and rolls back.
-- Run after 20261215191000, as a role that can insert auth.users.

do $$
declare
  v_edit uuid := gen_random_uuid();
  v_view uuid := gen_random_uuid();
  v_none uuid := gen_random_uuid();
  v_field_none uuid := gen_random_uuid();
  v_ok integer := 0;
  v_fail integer := 0;
  v_notes text := '';
  v_email text;
begin
  perform set_config('orbit.profile_sync', 'on', true);

  insert into auth.users (
    instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
    raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
    confirmation_token, email_change, email_change_token_new, recovery_token
  ) values
    ('00000000-0000-0000-0000-000000000000', v_edit, 'authenticated', 'authenticated',
     'logistics-grant-edit-' || v_edit::text || '@jordanfitness.com', '', now(),
     '{"provider":"email","providers":["email"]}'::jsonb, '{"full_name":"Grant Edit"}'::jsonb, now(), now(), '', '', '', ''),
    ('00000000-0000-0000-0000-000000000000', v_view, 'authenticated', 'authenticated',
     'logistics-grant-view-' || v_view::text || '@jordanfitness.com', '', now(),
     '{"provider":"email","providers":["email"]}'::jsonb, '{"full_name":"Grant View"}'::jsonb, now(), now(), '', '', '', ''),
    ('00000000-0000-0000-0000-000000000000', v_none, 'authenticated', 'authenticated',
     'logistics-grant-none-' || v_none::text || '@jordanfitness.com', '', now(),
     '{"provider":"email","providers":["email"]}'::jsonb, '{"full_name":"Grant None"}'::jsonb, now(), now(), '', '', '', ''),
    ('00000000-0000-0000-0000-000000000000', v_field_none, 'authenticated', 'authenticated',
     'logistics-grant-field-' || v_field_none::text || '@jordanfitness.com', '', now(),
     '{"provider":"email","providers":["email"]}'::jsonb, '{"full_name":"Field None"}'::jsonb, now(), now(), '', '', '', '');

  update public.profiles
  set role = 'staff', workspace_role = 'member', access_granted = true, is_active = true,
      team_member_type = 'secondary_field_engineer'
  where id in (v_edit, v_field_none);

  update public.profiles
  set role = 'staff', workspace_role = 'member', access_granted = true, is_active = true,
      team_member_type = 'not_field_engineer'
  where id in (v_view, v_none);

  perform private.replace_pulse_grants(v_edit, '{"people":"view","service":"none","supply":"none","operations":"edit","sales":"none","finance":"none","logistics":"edit"}'::jsonb);
  perform private.replace_pulse_grants(v_view, '{"people":"none","service":"none","supply":"none","operations":"none","sales":"none","finance":"none","logistics":"view"}'::jsonb);
  perform private.replace_pulse_grants(v_none, '{"people":"none","service":"none","supply":"none","operations":"edit","sales":"none","finance":"none","logistics":"none"}'::jsonb);
  perform private.replace_pulse_grants(v_field_none, '{"people":"view","service":"none","supply":"none","operations":"edit","sales":"none","finance":"none","logistics":"none"}'::jsonb);

  perform set_config('request.jwt.claim.sub', v_edit::text, true);
  perform set_config('request.jwt.claims', json_build_object('sub', v_edit, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
  if logistics.can_use() then v_ok := v_ok + 1; else v_fail := v_fail + 1; v_notes := v_notes || ' edit field engineer denied;'; end if;

  reset role;
  perform set_config('request.jwt.claim.sub', v_view::text, true);
  perform set_config('request.jwt.claims', json_build_object('sub', v_view, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
  if logistics.can_use() then v_ok := v_ok + 1; else v_fail := v_fail + 1; v_notes := v_notes || ' view denied;'; end if;

  reset role;
  perform set_config('request.jwt.claim.sub', v_none::text, true);
  perform set_config('request.jwt.claims', json_build_object('sub', v_none, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
  if logistics.can_use() then v_fail := v_fail + 1; v_notes := v_notes || ' operations edit opened logistics;'; else v_ok := v_ok + 1; end if;

  reset role;
  perform set_config('request.jwt.claim.sub', v_field_none::text, true);
  perform set_config('request.jwt.claims', json_build_object('sub', v_field_none, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
  if logistics.can_use() then v_fail := v_fail + 1; v_notes := v_notes || ' field engineer without grant allowed;'; else v_ok := v_ok + 1; end if;

  reset role;
  select email into v_email from public.profiles where id = v_edit;
  if v_email is null then v_fail := v_fail + 1; v_notes := v_notes || ' edit profile missing;'; else v_ok := v_ok + 1; end if;

  raise exception 'RESULTS: passed=% failed=% %', v_ok, v_fail, v_notes;
end $$;
