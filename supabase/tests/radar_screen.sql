-- Radar screening columns, list visibility and the sales override.
-- Raises RESULTS and rolls the block back. Run on TEST, not production.

do $$
declare
  v_editor uuid := gen_random_uuid();
  v_viewer uuid := gen_random_uuid();
  v_opp uuid;
  v_hidden boolean;
  v_status text;
  v_ok integer := 0;
  v_fail integer := 0;
  v_notes text := '';
begin
  insert into auth.users (
    instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
    raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
    confirmation_token, email_change, email_change_token_new, recovery_token
  )
  select '00000000-0000-0000-0000-000000000000', id, 'authenticated', 'authenticated',
         'radar-screen-' || id::text || '@jordanfitness.com', '', now(),
         '{"provider":"email","providers":["email"]}'::jsonb, '{}'::jsonb, now(), now(), '', '', '', ''
  from (values (v_editor), (v_viewer)) as people(id);

  update public.profiles
  set role = 'staff', workspace_role = 'member', access_granted = true, is_active = true, access_mode = 'custom'
  where id in (v_editor, v_viewer);

  insert into public.module_access (profile_id, module_id, enabled, access_level)
  values
    (v_editor, 'sales', true, 'edit'),
    (v_viewer, 'sales', true, 'view')
  on conflict (profile_id, module_id) do update
    set enabled = excluded.enabled, access_level = excluded.access_level;

  insert into public.radar_opportunities (source, notice_id, title, buyer, url, description)
  values ('planit', 'radar-screen-test', 'Garage gym conversion', 'A householder', 'https://www.planit.org.uk/radar-screen-test', 'A domestic garage gym')
  returning id into v_opp;

  select screen_status, screen_hidden into v_status, v_hidden
  from public.radar_opportunity_list where id = v_opp;
  if v_status = 'not_screened' and v_hidden = false then v_ok := v_ok + 1; else v_fail := v_fail + 1; v_notes := v_notes || ' default ' || coalesce(v_status, 'null') || ';'; end if;

  update public.radar_opportunities
  set screen_status = 'rejected',
      screen_relevant = false,
      screen_fit_score = 6,
      screen_category = 'not_a_fit',
      screen_reason = 'Domestic garage gym.',
      screen_model = 'gpt-6-luna',
      screened_at = now()
  where id = v_opp;
  select screen_hidden into v_hidden from public.radar_opportunity_list where id = v_opp;
  if v_hidden then v_ok := v_ok + 1; else v_fail := v_fail + 1; v_notes := v_notes || ' not hidden;'; end if;

  begin
    update public.radar_opportunities
    set screen_status = 'relevant', screen_relevant = false
    where id = v_opp;
    v_fail := v_fail + 1; v_notes := v_notes || ' bad result saved;';
  exception when check_violation then
    v_ok := v_ok + 1;
  end;

  perform set_config('request.jwt.claim.sub', v_editor::text, true);
  perform set_config('request.jwt.claims', json_build_object('sub', v_editor, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';

  begin
    update public.radar_opportunities set screen_status = 'relevant' where id = v_opp;
    v_fail := v_fail + 1; v_notes := v_notes || ' editor wrote the model;';
  exception when insufficient_privilege then
    v_ok := v_ok + 1;
  when others then
    if sqlerrm ilike '%feed%' then v_ok := v_ok + 1; else v_fail := v_fail + 1; v_notes := v_notes || ' model ' || sqlerrm || ';'; end if;
  end;

  update public.radar_opportunities
  set screen_override = 'restored',
      screen_override_at = now(),
      screen_override_by = v_editor
  where id = v_opp;
  if exists (
    select 1 from public.radar_opportunities
    where id = v_opp and screen_override = 'restored' and screen_status = 'rejected' and screen_hidden = false
  ) then v_ok := v_ok + 1; else v_fail := v_fail + 1; v_notes := v_notes || ' restore failed;'; end if;
  if exists (select 1 from public.radar_activity where opportunity_id = v_opp and summary = 'Screening restored') then
    v_ok := v_ok + 1;
  else
    v_fail := v_fail + 1; v_notes := v_notes || ' restore activity missing;';
  end if;

  reset role;
  perform set_config('request.jwt.claim.sub', v_viewer::text, true);
  perform set_config('request.jwt.claims', json_build_object('sub', v_viewer, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
  update public.radar_opportunities
  set screen_override = 'rejected', screen_override_at = now(), screen_override_by = v_viewer
  where id = v_opp;
  if not found then v_ok := v_ok + 1; else v_fail := v_fail + 1; v_notes := v_notes || ' viewer overrode;'; end if;

  reset role;
  if exists (
    select 1 from public.radar_opportunities
    where id = v_opp and screen_reason = 'Domestic garage gym.' and screen_override = 'restored'
  ) then v_ok := v_ok + 1; else v_fail := v_fail + 1; v_notes := v_notes || ' reason lost;'; end if;

  raise exception 'RESULTS ok=% fail=% %', v_ok, v_fail, v_notes;
end
$$;
