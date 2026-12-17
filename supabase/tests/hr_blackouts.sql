-- Blackout RLS, the non-blocking overlap list, and team-calendar privacy.
-- The block raises RESULTS and rolls back. Run on TEST as a role that can insert auth.users.

do $$
declare
  v_view uuid := gen_random_uuid();
  v_none uuid := gen_random_uuid();
  v_dir uuid := gen_random_uuid();
  v_admin uuid := gen_random_uuid();
  v_mgr uuid := gen_random_uuid();
  v_emp uuid := gen_random_uuid();
  v_emp_row uuid;
  v_mgr_row uuid;
  v_mgr_pos uuid;
  v_emp_pos uuid;
  v_company uuid;
  v_dept uuid;
  v_other uuid;
  v_sick uuid;
  v_ok integer := 0;
  v_fail integer := 0;
  v_notes text := '';
  v_count integer;
  v_labels jsonb;
  v_grid jsonb;
  v_href text;
  v_text text;
begin
  insert into auth.users (
    instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
    raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
    confirmation_token, email_change, email_change_token_new, recovery_token
  )
  select '00000000-0000-0000-0000-000000000000', id, 'authenticated', 'authenticated',
         'blackout-' || id::text || '@jordanfitness.com', '', now(),
         '{"provider":"email","providers":["email"]}'::jsonb, '{}'::jsonb, now(), now(), '', '', '', ''
  from (values (v_view), (v_none), (v_dir), (v_admin), (v_mgr), (v_emp)) as people(id);

  update public.profiles
  set role = 'staff', workspace_role = 'member', access_granted = true, is_active = true
  where id in (v_view, v_none, v_dir, v_mgr, v_emp);
  update public.profiles
  set role = 'admin', workspace_role = 'admin', access_granted = true, is_active = true
  where id = v_admin;

  update public.module_access
  set enabled = true
  where module_id = 'people'
    and profile_id in (v_view, v_dir, v_admin, v_mgr, v_emp);
  update public.module_access
  set enabled = false
  where module_id = 'people' and profile_id = v_none;

  insert into public.pulse_grants (profile_id, module_id, level)
  values
    (v_view, 'people', 'view'),
    (v_none, 'sales', 'view'),
    (v_dir, 'people', 'view'),
    (v_mgr, 'people', 'edit'),
    (v_emp, 'people', 'view')
  on conflict (profile_id, module_id) do update set level = excluded.level;

  insert into hr.directors (profile_id) values (v_dir);

  insert into hr.positions (title) values ('Blackout manager') returning id into v_mgr_pos;
  insert into hr.positions (title, reports_to_position_id) values ('Blackout report', v_mgr_pos) returning id into v_emp_pos;
  insert into hr.employees (profile_id, full_name, status, department, location, position_id)
  values (v_mgr, 'Morgan Blake', 'active', 'Installs', 'field', v_mgr_pos)
  returning id into v_mgr_row;
  insert into hr.employees (profile_id, full_name, status, department, location, position_id)
  values (v_emp, 'Avery Quinn', 'active', 'Installs', 'warehouse', v_emp_pos)
  returning id into v_emp_row;
  insert into hr.position_holders (position_id, employee_id) values (v_mgr_pos, v_mgr_row), (v_emp_pos, v_emp_row);

  insert into hr.sickness (employee_id, starts_on, ends_on, reason_category, status)
  values (v_emp_row, '2026-12-03', '2026-12-05', 'private migraine', 'open')
  returning id into v_sick;
  insert into hr.leave_requests (employee_id, starts_on, ends_on, days, kind, status)
  values (v_emp_row, '2026-12-14', '2026-12-16', 3, 'annual', 'approved');

  insert into hr.blackout_dates (scope, start_date, end_date, label)
  values ('company', '2026-12-01', '2026-12-24', 'Peak install season')
  returning id into v_company;
  insert into hr.blackout_dates (scope, department, start_date, end_date, label)
  values ('department', 'Installs', '2026-12-08', '2026-12-09', 'Install stocktake')
  returning id into v_dept;
  insert into hr.blackout_dates (scope, department, start_date, end_date, label)
  values ('department', 'Warehouse', '2026-12-18', '2026-12-19', 'Warehouse count');

  perform set_config('request.jwt.claim.sub', v_view::text, true);
  perform set_config('request.jwt.claims', json_build_object('sub', v_view, 'role', 'authenticated', 'aal', 'aal1')::text, true);
  execute 'set local role authenticated';
  select count(*) into v_count from hr.blackout_dates where label in ('Peak install season', 'Install stocktake', 'Warehouse count');
  if v_count = 3 then v_ok := v_ok + 1; else v_fail := v_fail + 1; v_notes := v_notes || ' view read ' || v_count || ';'; end if;
  select public.hr_blackout_labels('2026-12-08', '2026-12-09', 'Installs') into v_labels;
  if v_labels::text like '%Peak install season%' and v_labels::text like '%Install stocktake%' and v_labels::text not like '%Warehouse count%' then
    v_ok := v_ok + 1;
  else
    v_fail := v_fail + 1; v_notes := v_notes || ' labels ' || v_labels::text || ';';
  end if;
  select public.hr_team_grid('2026-12-01', '2026-12-31') into v_grid;
  v_text := v_grid::text;
  if v_text not like '%private migraine%' then v_ok := v_ok + 1; else v_fail := v_fail + 1; v_notes := v_notes || ' reason leaked;'; end if;
  select item->>'href' into v_href
  from jsonb_array_elements(v_grid->'spans') item
  where item->>'id' = v_sick::text;
  if v_href is null and v_text like '%sickness_open%' then v_ok := v_ok + 1; else v_fail := v_fail + 1; v_notes := v_notes || ' peer sick href ' || coalesce(v_href, 'null') || ';'; end if;
  begin
    insert into hr.blackout_dates (scope, start_date, end_date, label)
    values ('company', '2026-12-28', '2026-12-28', 'Should fail');
    v_fail := v_fail + 1; v_notes := v_notes || ' view inserted;';
  exception when others then
    if sqlerrm ilike '%row-level security%' or sqlerrm ilike '%permission denied%' or sqlerrm ilike '%policy%' then
      v_ok := v_ok + 1;
    else
      v_fail := v_fail + 1; v_notes := v_notes || ' view insert ' || sqlerrm || ';';
    end if;
  end;

  reset role;
  perform set_config('request.jwt.claim.sub', v_none::text, true);
  perform set_config('request.jwt.claims', json_build_object('sub', v_none, 'role', 'authenticated', 'aal', 'aal1')::text, true);
  execute 'set local role authenticated';
  select count(*) into v_count from hr.blackout_dates;
  if v_count = 0 then v_ok := v_ok + 1; else v_fail := v_fail + 1; v_notes := v_notes || ' sales read ' || v_count || ';'; end if;
  begin
    perform public.hr_team_grid('2026-12-01', '2026-12-31');
    v_fail := v_fail + 1; v_notes := v_notes || ' sales grid;';
  exception when others then
    if sqlerrm ilike '%cannot see the calendar%' then v_ok := v_ok + 1; else v_fail := v_fail + 1; v_notes := v_notes || ' sales grid ' || sqlerrm || ';'; end if;
  end;

  reset role;
  perform set_config('request.jwt.claim.sub', v_dir::text, true);
  perform set_config('request.jwt.claims', json_build_object('sub', v_dir, 'role', 'authenticated', 'aal', 'aal2')::text, true);
  execute 'set local role authenticated';
  insert into hr.blackout_dates (scope, department, start_date, end_date, label)
  values ('department', 'Office', '2026-12-29', '2026-12-30', 'Office shutdown')
  returning id into v_other;
  if v_other is not null then v_ok := v_ok + 1; else v_fail := v_fail + 1; v_notes := v_notes || ' director insert;'; end if;
  select public.hr_team_grid('2026-12-01', '2026-12-31') into v_grid;
  select item->>'href' into v_href
  from jsonb_array_elements(v_grid->'spans') item
  where item->>'id' = v_sick::text;
  if v_href like '%/people/team/%tab=sickness' and v_grid::text not like '%private migraine%' then
    v_ok := v_ok + 1;
  else
    v_fail := v_fail + 1; v_notes := v_notes || ' director href ' || coalesce(v_href, 'null') || ';';
  end if;
  delete from hr.blackout_dates where id = v_other;
  get diagnostics v_count = row_count;
  if v_count = 1 then v_ok := v_ok + 1; else v_fail := v_fail + 1; v_notes := v_notes || ' director delete;'; end if;

  reset role;
  perform set_config('request.jwt.claim.sub', v_admin::text, true);
  perform set_config('request.jwt.claims', json_build_object('sub', v_admin, 'role', 'authenticated', 'aal', 'aal2')::text, true);
  execute 'set local role authenticated';
  update hr.blackout_dates set label = 'Peak install season' where id = v_company;
  get diagnostics v_count = row_count;
  if v_count = 1 then v_ok := v_ok + 1; else v_fail := v_fail + 1; v_notes := v_notes || ' admin update;'; end if;

  reset role;
  perform set_config('request.jwt.claim.sub', v_mgr::text, true);
  perform set_config('request.jwt.claims', json_build_object('sub', v_mgr, 'role', 'authenticated', 'aal', 'aal2')::text, true);
  execute 'set local role authenticated';
  select public.hr_team_grid('2026-12-01', '2026-12-31') into v_grid;
  select item->>'href' into v_href
  from jsonb_array_elements(v_grid->'spans') item
  where item->>'id' = v_sick::text;
  if v_href is not null and v_grid::text not like '%private migraine%' then v_ok := v_ok + 1; else v_fail := v_fail + 1; v_notes := v_notes || ' manager href;'; end if;
  select count(*) into v_count from jsonb_array_elements(v_grid->'people') person where (person->>'approvee')::boolean;
  if v_count >= 1 then v_ok := v_ok + 1; else v_fail := v_fail + 1; v_notes := v_notes || ' approvees ' || v_count || ';'; end if;
  begin
    insert into hr.blackout_dates (scope, start_date, end_date, label)
    values ('company', '2026-12-27', '2026-12-27', 'Manager block');
    v_fail := v_fail + 1; v_notes := v_notes || ' manager inserted;';
  exception when others then
    v_ok := v_ok + 1;
  end;

  reset role;
  begin
    insert into hr.blackout_dates (scope, department, start_date, end_date, label)
    values ('department', null, '2026-12-01', '2026-12-02', 'Missing department');
    v_fail := v_fail + 1; v_notes := v_notes || ' null department stored;';
  exception when others then
    if sqlerrm ilike '%department%' then v_ok := v_ok + 1; else v_fail := v_fail + 1; v_notes := v_notes || ' dept check ' || sqlerrm || ';'; end if;
  end;

  raise exception 'RESULTS ok=% fail=% %', v_ok, v_fail, v_notes;
end
$$;
