-- Radar v2 RLS, guard and bulk-update checks.
-- Raises RESULTS and rolls the block back. Run as a role that can insert auth.users.

do $$
declare
  v_editor uuid := gen_random_uuid();
  v_viewer uuid := gen_random_uuid();
  v_none uuid := gen_random_uuid();
  v_owner uuid := gen_random_uuid();
  v_opp uuid;
  v_count integer;
  v_ok integer := 0;
  v_fail integer := 0;
  v_notes text := '';
  v_kind text;
  v_result jsonb;
begin
  insert into auth.users (
    instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
    raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
    confirmation_token, email_change, email_change_token_new, recovery_token
  )
  select '00000000-0000-0000-0000-000000000000', id, 'authenticated', 'authenticated',
         'radar-v2-' || id::text || '@jordanfitness.com', '', now(),
         '{"provider":"email","providers":["email"]}'::jsonb, '{}'::jsonb, now(), now(), '', '', '', ''
  from (values (v_editor), (v_viewer), (v_none), (v_owner)) as people(id);

  update public.profiles
  set role = 'staff', workspace_role = 'member', access_granted = true, is_active = true, access_mode = 'custom'
  where id in (v_editor, v_viewer, v_none, v_owner);

  insert into public.module_access (profile_id, module_id, enabled, access_level)
  values
    (v_editor, 'sales', true, 'edit'),
    (v_viewer, 'sales', true, 'view'),
    (v_none, 'sales', false, 'none'),
    (v_owner, 'sales', true, 'edit')
  on conflict (profile_id, module_id) do update
    set enabled = excluded.enabled, access_level = excluded.access_level;

  insert into public.radar_opportunities (source, notice_id, title, buyer, url, description, applicant)
  values ('planit', 'radar-v2-test', 'New gym equipment', 'Example Gym Ltd', 'https://www.planit.org.uk/radar-v2-test', 'A gym fit-out', 'Example Gym Ltd')
  returning id into v_opp;

  select kind into v_kind from public.radar_opportunities where id = v_opp;
  if v_kind = 'tender' then v_ok := v_ok + 1; else v_fail := v_fail + 1; v_notes := v_notes || ' kind ' || coalesce(v_kind, 'null') || ';'; end if;
  if (select count(*) from public.radar_companies) >= 4 then v_ok := v_ok + 1; else v_fail := v_fail + 1; v_notes := v_notes || ' companies short;'; end if;

  perform set_config('request.jwt.claim.sub', v_editor::text, true);
  perform set_config('request.jwt.claims', json_build_object('sub', v_editor, 'role', 'authenticated')::text, true);
  begin
    update public.radar_opportunities set title = 'Changed by a user' where id = v_opp;
    v_fail := v_fail + 1; v_notes := v_notes || ' guard allowed title;';
  exception when others then
    if sqlerrm ilike '%set by the feed%' then v_ok := v_ok + 1; else v_fail := v_fail + 1; v_notes := v_notes || ' title ' || sqlerrm || ';'; end if;
  end;

  execute 'set local role authenticated';

  update public.radar_opportunities
  set outreach_status = 'contacted', owner_id = v_owner
  where id = v_opp;
  if exists (
    select 1 from public.radar_opportunities
    where id = v_opp and outreach_status = 'contacted' and owner_id = v_owner
  ) then v_ok := v_ok + 1; else v_fail := v_fail + 1; v_notes := v_notes || ' outreach not saved;'; end if;
  if exists (select 1 from public.radar_activity where opportunity_id = v_opp and category = 'outreach') then
    v_ok := v_ok + 1;
  else
    v_fail := v_fail + 1; v_notes := v_notes || ' outreach activity missing;';
  end if;

  select public.radar_bulk_update(array[v_opp], 'archive', null) into v_result;
  if (v_result ->> 'updated')::integer = 1 then v_ok := v_ok + 1; else v_fail := v_fail + 1; v_notes := v_notes || ' archive ' || v_result::text || ';'; end if;

  begin
    insert into public.radar_activity (opportunity_id, category, summary)
    values (v_opp, 'note', 'Direct insert');
    v_fail := v_fail + 1; v_notes := v_notes || ' direct activity insert;';
  exception when insufficient_privilege then
    v_ok := v_ok + 1;
  end;

  reset role;
  perform set_config('request.jwt.claim.sub', v_viewer::text, true);
  perform set_config('request.jwt.claims', json_build_object('sub', v_viewer, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
  select count(*) into v_count from public.radar_opportunity_list where id = v_opp;
  if v_count = 1 then v_ok := v_ok + 1; else v_fail := v_fail + 1; v_notes := v_notes || ' viewer list ' || v_count || ';'; end if;
  update public.radar_opportunities set outreach_status = 'won' where id = v_opp;
  if not found then v_ok := v_ok + 1; else v_fail := v_fail + 1; v_notes := v_notes || ' viewer updated;'; end if;
  begin
    perform public.radar_bulk_update(array[v_opp], 'reject', 'Not a fit');
    v_fail := v_fail + 1; v_notes := v_notes || ' viewer bulk;';
  exception when others then
    if sqlerrm ilike '%Sales edit%' then v_ok := v_ok + 1; else v_fail := v_fail + 1; v_notes := v_notes || ' viewer bulk ' || sqlerrm || ';'; end if;
  end;

  reset role;
  perform set_config('request.jwt.claim.sub', v_none::text, true);
  perform set_config('request.jwt.claims', json_build_object('sub', v_none, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
  select count(*) into v_count from public.radar_opportunities where id = v_opp;
  if v_count = 0 then v_ok := v_ok + 1; else v_fail := v_fail + 1; v_notes := v_notes || ' stranger saw ' || v_count || ';'; end if;

  reset role;
  if exists (
    select 1 from public.radar_opportunities
    where id = v_opp and title = 'New gym equipment' and sales_notes is null
  ) then v_ok := v_ok + 1; else v_fail := v_fail + 1; v_notes := v_notes || ' feed title changed;'; end if;

  raise exception 'RESULTS ok=% fail=% %', v_ok, v_fail, v_notes;
end
$$;
