-- A rejected time edit must leave the visit unchanged. A confirmed edit, and a crew
-- change, must show on both public.ops_schedule and public.service_board.
-- Raises RESULTS and rolls back. Run on TEST. Not for production.

do $$
declare
  v_office uuid := gen_random_uuid();
  v_ada uuid;
  v_bo uuid;
  v_early uuid;
  v_late uuid;
  v_ok integer := 0;
  v_fail integer := 0;
  v_notes text := '';
  v_start time;
  v_sched jsonb;
  v_board jsonb;
  v_label text;
  v_row text;
  v_window text;
begin
  perform set_config('orbit.profile_sync', 'on', true);
  insert into auth.users (
    instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
    raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
    confirmation_token, email_change, email_change_token_new, recovery_token
  )
  values (
    '00000000-0000-0000-0000-000000000000', v_office, 'authenticated', 'authenticated',
    'timecheck-' || v_office::text || '@example.com', '', now(),
    '{"provider":"email","providers":["email"]}'::jsonb, '{}'::jsonb, now(), now(), '', '', '', ''
  );

  update public.profiles
  set role = 'staff', workspace_role = 'member', access_mode = 'custom', access_granted = true, is_active = true
  where id = v_office;
  update public.module_access set access_level = 'edit', enabled = true
  where profile_id = v_office and module_id in ('operations', 'service');

  insert into ops.resources (resource_type, name, status)
  values ('installer', 'TIMECHECK Ada', 'active') returning id into v_ada;
  insert into ops.resources (resource_type, name, status)
  values ('installer', 'TIMECHECK Bo', 'active') returning id into v_bo;

  perform set_config('request.jwt.claim.sub', v_office::text, true);
  perform set_config('request.jwt.claims', json_build_object('sub', v_office, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';

  v_early := public.service_visit_save(null, jsonb_build_object(
    'customerName', 'TIMECHECK Early Gym',
    'addressLine1', '1 Time Lane',
    'postcode', 'PE30 1AA',
    'visitType', 'repair',
    'visitOn', '2026-12-10',
    'windowStart', '11:00',
    'windowEnd', '12:30',
    'durationMinutes', 60,
    'assigneeIds', jsonb_build_array(v_ada, v_bo)
  ));
  v_late := public.service_visit_save(null, jsonb_build_object(
    'customerName', 'TIMECHECK Late Gym',
    'addressLine1', '2 Time Lane',
    'postcode', 'PE30 1AB',
    'visitType', 'repair',
    'visitOn', '2026-12-10',
    'windowStart', '16:00',
    'windowEnd', '17:00',
    'durationMinutes', 60,
    'assigneeIds', jsonb_build_array(v_ada, v_bo)
  ));

  begin
    perform public.service_visit_save(v_late, jsonb_build_object(
      'customerName', 'TIMECHECK Late Gym',
      'addressLine1', '2 Time Lane',
      'postcode', 'PE30 1AB',
      'visitType', 'repair',
      'visitOn', '2026-12-10',
      'windowStart', '11:00',
      'windowEnd', '12:00',
      'durationMinutes', 60,
      'assigneeIds', jsonb_build_array(v_ada, v_bo)
    ));
    v_fail := v_fail + 1; v_notes := v_notes || ' overlap committed;';
  exception when others then
    if sqlerrm ilike '%These times overlap%' then
      v_ok := v_ok + 1;
    else
      v_fail := v_fail + 1; v_notes := v_notes || ' overlap ' || sqlerrm || ';';
    end if;
  end;

  reset role;
  select window_start into v_start from svc.visits where id = v_late;
  if v_start = time '16:00' then
    v_ok := v_ok + 1;
  else
    v_fail := v_fail + 1; v_notes := v_notes || ' rejected save changed ' || coalesce(v_start::text, 'null') || ';';
  end if;

  perform set_config('request.jwt.claim.sub', v_office::text, true);
  perform set_config('request.jwt.claims', json_build_object('sub', v_office, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
  v_sched := public.ops_schedule('2026-12-07', '2026-12-11');
  select item->>'label' into v_label
  from jsonb_array_elements(v_sched->'events') as item
  where item->>'href' = '/service/visits/' || v_late::text
  limit 1;
  if v_label = 'Service 16:00 · TIMECHECK Late Gym' then
    v_ok := v_ok + 1;
  else
    v_fail := v_fail + 1; v_notes := v_notes || ' schedule kept ' || coalesce(v_label, 'null') || ';';
  end if;

  perform public.service_visit_save(v_late, jsonb_build_object(
    'customerName', 'TIMECHECK Late Gym',
    'addressLine1', '2 Time Lane',
    'postcode', 'PE30 1AB',
    'visitType', 'repair',
    'visitOn', '2026-12-10',
    'windowStart', '11:00',
    'windowEnd', '12:00',
    'durationMinutes', 60,
    'confirmOverlap', true,
    'assigneeIds', jsonb_build_array(v_ada, v_bo)
  ));

  v_sched := public.ops_schedule('2026-12-07', '2026-12-11');
  if (
    select count(*) from jsonb_array_elements(v_sched->'events') as item
    where item->>'href' = '/service/visits/' || v_late::text
      and item->>'day' = '2026-12-10'
      and item->>'label' = 'Service 11:00 · TIMECHECK Late Gym'
      and item->>'rowId' in (v_ada::text, v_bo::text)
  ) = 2 then
    v_ok := v_ok + 1;
  else
    v_fail := v_fail + 1; v_notes := v_notes || ' confirmed schedule missed;';
  end if;

  v_board := public.service_board('2026-12-07', '2026-12-11');
  if (
    select count(*) from jsonb_array_elements(v_board->'stops') as item
    where item->>'id' = v_late::text
      and item->>'day' = '2026-12-10'
      and item->>'windowStart' = '11:00'
      and item->>'windowEnd' = '12:00'
      and item->>'resourceId' in (v_ada::text, v_bo::text)
  ) = 2 then
    v_ok := v_ok + 1;
  else
    v_fail := v_fail + 1; v_notes := v_notes || ' confirmed board missed;';
  end if;

  perform public.service_visit_save(v_late, jsonb_build_object(
    'customerName', 'TIMECHECK Late Gym',
    'addressLine1', '2 Time Lane',
    'postcode', 'PE30 1AB',
    'visitType', 'repair',
    'visitOn', '2026-12-10',
    'windowStart', '15:00',
    'windowEnd', '16:00',
    'durationMinutes', 60,
    'assigneeIds', jsonb_build_array(v_bo)
  ));

  v_sched := public.ops_schedule('2026-12-07', '2026-12-11');
  select item->>'rowId', item->>'label' into v_row, v_label
  from jsonb_array_elements(v_sched->'events') as item
  where item->>'href' = '/service/visits/' || v_late::text;
  if v_row = v_bo::text and v_label = 'Service 15:00 · TIMECHECK Late Gym'
     and not exists (
       select 1 from jsonb_array_elements(v_sched->'events') as item
       where item->>'href' = '/service/visits/' || v_late::text
         and item->>'rowId' = v_ada::text
     )
  then
    v_ok := v_ok + 1;
  else
    v_fail := v_fail + 1; v_notes := v_notes || ' crew schedule ' || coalesce(v_row, 'null') || ' ' || coalesce(v_label, 'null') || ';';
  end if;

  v_board := public.service_board('2026-12-07', '2026-12-11');
  select item->>'resourceId', item->>'windowStart' into v_row, v_window
  from jsonb_array_elements(v_board->'stops') as item
  where item->>'id' = v_late::text;
  if v_row = v_bo::text and v_window = '15:00'
     and (
       select count(*) from jsonb_array_elements(v_board->'stops') as item
       where item->>'id' = v_late::text
     ) = 1
  then
    v_ok := v_ok + 1;
  else
    v_fail := v_fail + 1; v_notes := v_notes || ' crew board ' || coalesce(v_row, 'null') || ' ' || coalesce(v_window, 'null') || ';';
  end if;

  perform public.service_visit_save(v_early, jsonb_build_object(
    'customerName', 'TIMECHECK Early Gym',
    'addressLine1', '1 Time Lane',
    'postcode', 'PE30 1AA',
    'visitType', 'repair',
    'visitOn', '2026-12-11',
    'windowStart', '09:30',
    'windowEnd', '10:30',
    'durationMinutes', 60,
    'assigneeIds', jsonb_build_array(v_ada)
  ));
  v_sched := public.ops_schedule('2026-12-07', '2026-12-11');
  v_board := public.service_board('2026-12-07', '2026-12-11');
  if exists (
       select 1 from jsonb_array_elements(v_sched->'events') as item
       where item->>'href' = '/service/visits/' || v_early::text
         and item->>'day' = '2026-12-11'
         and item->>'label' = 'Service 09:30 · TIMECHECK Early Gym'
         and item->>'rowId' = v_ada::text
     )
     and exists (
       select 1 from jsonb_array_elements(v_board->'stops') as item
       where item->>'id' = v_early::text
         and item->>'day' = '2026-12-11'
         and item->>'windowStart' = '09:30'
         and item->>'resourceId' = v_ada::text
     )
  then
    v_ok := v_ok + 1;
  else
    v_fail := v_fail + 1; v_notes := v_notes || ' date move missed;';
  end if;

  raise exception 'RESULTS ok=% fail=% %', v_ok, v_fail, v_notes;
end
$$;
