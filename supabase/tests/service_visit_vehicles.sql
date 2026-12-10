-- Service van assignment shows on the schedule and the board, and moves with the time.
-- A clash warns and does not stick until confirmed. Raises RESULTS and rolls back.
-- Run on TEST after 20261210090745_service_visit_vehicles.sql. Not for production.

do $$
declare
  v_office uuid := gen_random_uuid();
  v_ada uuid;
  v_free uuid;
  v_busy uuid;
  v_install_van uuid;
  v_off uuid;
  v_unfit uuid;
  v_quote uuid;
  v_install uuid;
  v_task uuid;
  v_check uuid;
  v_early uuid;
  v_late uuid;
  v_ok integer := 0;
  v_fail integer := 0;
  v_notes text := '';
  v_count integer;
  v_label text;
  v_row text;
  v_window text;
  v_kind text;
  v_sched jsonb;
  v_board jsonb;
  v_open jsonb;
begin
  perform set_config('orbit.profile_sync', 'on', true);
  insert into auth.users (
    instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
    raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
    confirmation_token, email_change, email_change_token_new, recovery_token
  )
  values (
    '00000000-0000-0000-0000-000000000000', v_office, 'authenticated', 'authenticated',
    'vancheck-' || v_office::text || '@example.com', '', now(),
    '{"provider":"email","providers":["email"]}'::jsonb, '{}'::jsonb, now(), now(), '', '', '', ''
  );
  update public.profiles
  set role = 'staff', workspace_role = 'member', access_mode = 'custom', access_granted = true, is_active = true
  where id = v_office;
  update public.module_access set access_level = 'edit', enabled = true
  where profile_id = v_office and module_id in ('operations', 'service');

  insert into ops.resources (resource_type, name, status) values ('installer', 'VANCHECK Ada', 'active') returning id into v_ada;
  insert into ops.vans (registration, make_model, active) values ('TC70 AAA', 'VW Crafter', true) returning id into v_free;
  insert into ops.vans (registration, make_model, active) values ('TC71 BBB', 'VW Transporter', true) returning id into v_busy;
  insert into ops.vans (registration, make_model, active) values ('TC72 CCC', 'VW Crafter', true) returning id into v_install_van;
  insert into ops.vans (registration, make_model, active) values ('TC73 DDD', 'VW Crafter', true) returning id into v_off;
  insert into ops.vans (registration, make_model, active) values ('TC74 EEE', 'VW Crafter', true) returning id into v_unfit;

  insert into ops.resources (resource_type, name, status) values ('van', 'TC73 DDD', 'active');
  insert into ops.unavailability (resource_id, starts_on, ends_on, reason)
  select id, '2026-12-11', '2026-12-11', 'off_road' from ops.resources where name = 'TC73 DDD';

  insert into ops.install_quotes (created_by, order_number, payload)
  values (v_office, 'VANCHECK-1', '{}'::jsonb) returning id into v_quote;
  insert into ops.installs (
    quote_id, order_number, install_price, start_on, end_on, customer_name,
    booking_rep_id, crew, van_size, van_count
  ) values (
    v_quote, 'VANCHECK-1', 0, '2026-12-10', '2026-12-10', 'VANCHECK Install Gym',
    v_office, 1, 'crafter', 1
  ) returning id into v_install;
  insert into ops.visit_sheets (install_id, visit_type, vehicle_reg)
  values (v_install, 'install', 'TC72 CCC');
  insert into ops.install_prep_tasks (install_id, kind, title)
  values (v_install, 'vehicle_check', 'VANCHECK vehicle') returning id into v_task;
  insert into ops.vehicle_checks (
    install_id, task_id, driver_id, van_id,
    lights, indicators, mirrors, brakes, fueled, tyre_pressure, tread_depth,
    no_warning_lights, new_damage, fit_to_drive, confirmed
  ) values (
    v_install, v_task, v_office, v_unfit,
    true, true, true, true, true, 32, 4,
    true, false, false, true
  ) returning id into v_check;
  insert into ops.vehicle_flags (install_id, van_id, check_id, reason)
  values (v_install, v_unfit, v_check, 'unfit');

  perform set_config('request.jwt.claim.sub', v_office::text, true);
  perform set_config('request.jwt.claims', json_build_object('sub', v_office, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';

  v_early := public.service_visit_save(null, jsonb_build_object(
    'customerName', 'VANCHECK Early Gym',
    'addressLine1', '1 Van Lane',
    'postcode', 'PE30 1AA',
    'visitType', 'repair',
    'visitOn', '2026-12-10',
    'windowStart', '11:00',
    'windowEnd', '12:00',
    'durationMinutes', 60,
    'assigneeIds', jsonb_build_array(v_ada),
    'vanIds', jsonb_build_array(v_free)
  ));

  v_sched := public.ops_schedule('2026-12-07', '2026-12-11');
  select item->>'rowId', item->>'label', item->>'kind' into v_row, v_label, v_kind
  from jsonb_array_elements(v_sched->'events') as item
  where item->>'href' = '/service/visits/' || v_early::text and item->>'rowKind' = 'van';
  if v_row = v_free::text and v_label = 'Service 11:00 · VANCHECK Early Gym' and v_kind = 'service' then
    v_ok := v_ok + 1;
  else
    v_fail := v_fail + 1; v_notes := v_notes || ' schedule ' || coalesce(v_row, 'null') || ' ' || coalesce(v_label, 'null') || ';';
  end if;

  v_board := public.service_board('2026-12-07', '2026-12-11');
  select item->>'resourceId', item->>'windowStart' into v_row, v_window
  from jsonb_array_elements(v_board->'stops') as item
  where item->>'id' = v_early::text and item->>'resourceId' = v_free::text;
  if v_row = v_free::text and v_window = '11:00'
     and exists (
       select 1 from jsonb_array_elements(v_board->'vehicles') as van
       where van->>'id' = v_free::text and van->>'name' = 'TC70 AAA · VW Crafter'
     )
  then
    v_ok := v_ok + 1;
  else
    v_fail := v_fail + 1; v_notes := v_notes || ' board;';
  end if;

  perform public.service_visit_save(v_early, jsonb_build_object(
    'customerName', 'VANCHECK Early Gym',
    'addressLine1', '1 Van Lane',
    'postcode', 'PE30 1AA',
    'visitType', 'repair',
    'visitOn', '2026-12-10',
    'windowStart', '15:00',
    'windowEnd', '16:00',
    'durationMinutes', 60,
    'assigneeIds', jsonb_build_array(v_ada),
    'vanIds', jsonb_build_array(v_free)
  ));
  v_sched := public.ops_schedule('2026-12-07', '2026-12-11');
  v_board := public.service_board('2026-12-07', '2026-12-11');
  if exists (
       select 1 from jsonb_array_elements(v_sched->'events') as item
       where item->>'href' = '/service/visits/' || v_early::text
         and item->>'rowKind' = 'van' and item->>'rowId' = v_free::text
         and item->>'label' = 'Service 15:00 · VANCHECK Early Gym'
     )
     and exists (
       select 1 from jsonb_array_elements(v_board->'stops') as item
       where item->>'id' = v_early::text and item->>'resourceId' = v_free::text
         and item->>'windowStart' = '15:00'
     )
  then
    v_ok := v_ok + 1;
  else
    v_fail := v_fail + 1; v_notes := v_notes || ' time move;';
  end if;

  if exists (
    select 1 from jsonb_array_elements(v_sched->'events') as item
    where item->>'rowKind' = 'van' and item->>'rowId' = v_install_van::text
      and item->>'kind' = 'booking' and item->>'label' = 'VANCHECK-1'
  ) then
    v_ok := v_ok + 1;
  else
    v_fail := v_fail + 1; v_notes := v_notes || ' install booking missing;';
  end if;

  begin
    perform public.service_visit_save(null, jsonb_build_object(
      'customerName', 'VANCHECK Clash Gym',
      'addressLine1', '2 Van Lane',
      'postcode', 'PE30 1AB',
      'visitType', 'repair',
      'visitOn', '2026-12-10',
      'windowStart', '15:30',
      'windowEnd', '16:30',
      'durationMinutes', 60,
      'assigneeIds', '[]'::jsonb,
      'vanIds', jsonb_build_array(v_free)
    ));
    v_fail := v_fail + 1; v_notes := v_notes || ' van clash committed;';
  exception when others then
    if sqlerrm ilike '%These times overlap%' and sqlerrm ilike '%TC70 AAA%' then
      v_ok := v_ok + 1;
    else
      v_fail := v_fail + 1; v_notes := v_notes || ' van clash ' || sqlerrm || ';';
    end if;
  end;

  begin
    perform public.service_visit_save(null, jsonb_build_object(
      'customerName', 'VANCHECK Install Clash',
      'addressLine1', '3 Van Lane',
      'postcode', 'PE30 1AC',
      'visitType', 'repair',
      'visitOn', '2026-12-10',
      'windowStart', '09:00',
      'windowEnd', '10:00',
      'durationMinutes', 60,
      'assigneeIds', '[]'::jsonb,
      'vanIds', jsonb_build_array(v_install_van)
    ));
    v_fail := v_fail + 1; v_notes := v_notes || ' install clash committed;';
  exception when others then
    if sqlerrm ilike '%on install VANCHECK-1%' then v_ok := v_ok + 1;
    else v_fail := v_fail + 1; v_notes := v_notes || ' install clash ' || sqlerrm || ';'; end if;
  end;

  begin
    perform public.service_visit_save(null, jsonb_build_object(
      'customerName', 'VANCHECK Off Road',
      'addressLine1', '4 Van Lane',
      'postcode', 'PE30 1AD',
      'visitType', 'repair',
      'visitOn', '2026-12-11',
      'windowStart', '09:00',
      'windowEnd', '10:00',
      'durationMinutes', 60,
      'assigneeIds', '[]'::jsonb,
      'vanIds', jsonb_build_array(v_off)
    ));
    v_fail := v_fail + 1; v_notes := v_notes || ' off road committed;';
  exception when others then
    if sqlerrm ilike '%is off road%' then v_ok := v_ok + 1;
    else v_fail := v_fail + 1; v_notes := v_notes || ' off road ' || sqlerrm || ';'; end if;
  end;

  begin
    perform public.service_visit_save(null, jsonb_build_object(
      'customerName', 'VANCHECK Unfit',
      'addressLine1', '5 Van Lane',
      'postcode', 'PE30 1AE',
      'visitType', 'repair',
      'visitOn', '2026-12-11',
      'windowStart', '11:00',
      'windowEnd', '12:00',
      'durationMinutes', 60,
      'assigneeIds', '[]'::jsonb,
      'vanIds', jsonb_build_array(v_unfit)
    ));
    v_fail := v_fail + 1; v_notes := v_notes || ' unfit committed;';
  exception when others then
    if sqlerrm ilike '%not fit to drive%' then v_ok := v_ok + 1;
    else v_fail := v_fail + 1; v_notes := v_notes || ' unfit ' || sqlerrm || ';'; end if;
  end;

  v_late := public.service_visit_save(null, jsonb_build_object(
    'customerName', 'VANCHECK Kept Gym',
    'addressLine1', '6 Van Lane',
    'postcode', 'PE30 1AF',
    'visitType', 'repair',
    'visitOn', '2026-12-10',
    'windowStart', '15:30',
    'windowEnd', '16:30',
    'durationMinutes', 60,
    'confirmOverlap', true,
    'assigneeIds', '[]'::jsonb,
    'vanIds', jsonb_build_array(v_free)
  ));

  reset role;
  select count(*) into v_count from svc.visit_vans where visit_id = v_late and van_id = v_free;
  if v_count = 1 then v_ok := v_ok + 1; else v_fail := v_fail + 1; v_notes := v_notes || ' confirm vans ' || v_count::text || ';'; end if;
  select count(*) into v_count from svc.sites where customer_name = 'VANCHECK Clash Gym';
  if v_count = 0 then v_ok := v_ok + 1; else v_fail := v_fail + 1; v_notes := v_notes || ' clash left a visit;'; end if;

  perform set_config('request.jwt.claim.sub', v_office::text, true);
  perform set_config('request.jwt.claims', json_build_object('sub', v_office, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
  perform public.service_visit_save(v_early, jsonb_build_object(
    'customerName', 'VANCHECK Early Gym',
    'addressLine1', '1 Van Lane',
    'postcode', 'PE30 1AA',
    'visitType', 'repair',
    'visitOn', '2026-12-10',
    'windowStart', '08:00',
    'windowEnd', '09:00',
    'durationMinutes', 60,
    'assigneeIds', jsonb_build_array(v_ada)
  ));
  reset role;
  select count(*) into v_count from svc.visit_vans where visit_id = v_early;
  if v_count = 1 then v_ok := v_ok + 1; else v_fail := v_fail + 1; v_notes := v_notes || ' omitted vans cleared;'; end if;

  perform set_config('request.jwt.claim.sub', v_office::text, true);
  perform set_config('request.jwt.claims', json_build_object('sub', v_office, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
  v_open := public.service_visit_open(v_early);
  if v_open->'vehicles'->0->>'id' = v_free::text and v_open->'vehicles'->0->>'name' = 'TC70 AAA · VW Crafter' then
    v_ok := v_ok + 1;
  else
    v_fail := v_fail + 1; v_notes := v_notes || ' open vehicles;';
  end if;

  raise exception 'RESULTS ok=% fail=% %', v_ok, v_fail, v_notes;
end
$$;
