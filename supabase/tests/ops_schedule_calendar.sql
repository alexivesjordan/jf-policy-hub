-- Calendar read: shared visit, weekend, month range, no row changes.
-- Run on TEST as a role that can insert auth.users. Not for production.
-- Raises RESULTS and rolls back. Names are fixtures.

do $$
declare
  v_office uuid := gen_random_uuid();
  v_eng_a uuid := gen_random_uuid();
  v_eng_b uuid := gen_random_uuid();
  v_service uuid := gen_random_uuid();
  v_a uuid;
  v_b uuid;
  v_van uuid;
  v_visit uuid;
  v_ok integer := 0;
  v_fail integer := 0;
  v_notes text := '';
  v_sched jsonb;
  v_rows integer;
  v_before integer;
  v_after integer;
begin
  perform set_config('orbit.profile_sync', 'on', true);
  insert into auth.users (
    instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
    raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
    confirmation_token, email_change, email_change_token_new, recovery_token
  )
  select '00000000-0000-0000-0000-000000000000', id, 'authenticated', 'authenticated',
         'cal-test-' || id::text || '@example.com', '', now(),
         '{"provider":"email","providers":["email"]}'::jsonb, '{}'::jsonb, now(), now(), '', '', '', ''
  from (values (v_office), (v_eng_a), (v_eng_b), (v_service)) as people(id);

  update public.profiles
  set role = 'staff', workspace_role = 'member', access_mode = 'custom', access_granted = true, is_active = true
  where id in (v_office, v_eng_a, v_eng_b, v_service);
  update public.module_access set access_level = 'edit', enabled = true where profile_id = v_office and module_id = 'operations';
  update public.module_access set access_level = 'none', enabled = false where profile_id = v_office and module_id = 'service';
  update public.module_access set access_level = 'edit', enabled = true where profile_id = v_service and module_id = 'service';
  update public.module_access set access_level = 'none', enabled = false where profile_id in (v_eng_a, v_eng_b) and module_id in ('operations', 'service');

  insert into ops.resources (resource_type, name, profile_id, status)
  values ('installer', 'Casey North', v_eng_a, 'active') returning id into v_a;
  insert into ops.resources (resource_type, name, profile_id, status)
  values ('installer', 'Drew South', v_eng_b, 'active') returning id into v_b;
  insert into ops.vans (registration, make_model, active)
  values ('BV70 CAL', 'VW Crafter', true) returning id into v_van;

  perform set_config('request.jwt.claim.sub', v_service::text, true);
  perform set_config('request.jwt.claims', json_build_object('sub', v_service, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
  v_visit := public.service_visit_save(null, jsonb_build_object(
    'customerName', 'Training Station',
    'addressLine1', '1 High Road',
    'city', 'Basildon',
    'postcode', 'SS14 1AA',
    'contactName', 'Pat Example',
    'contactPhone', '01268 000111',
    'visitType', 'repair',
    'visitOn', '2026-12-10',
    'windowStart', '11:00',
    'windowEnd', '12:30',
    'durationMinutes', 90,
    'assigneeIds', jsonb_build_array(v_a, v_b),
    'vanIds', jsonb_build_array(v_van),
    'lines', jsonb_build_array(jsonb_build_object('kind', 'work', 'description', 'Belt'))
  ));

  reset role;
  select count(*) into v_before from svc.visits;
  perform set_config('request.jwt.claim.sub', v_office::text, true);
  perform set_config('request.jwt.claims', json_build_object('sub', v_office, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';

  v_sched := public.ops_schedule('2026-12-07', '2026-12-13');
  select count(*) into v_rows
  from jsonb_array_elements(v_sched->'events') as item
  where item->>'eventKey' = 'visit:' || v_visit::text;
  if v_rows = 3
     and exists (
       select 1 from jsonb_array_elements(v_sched->'events') as item
       where item->>'eventKey' = 'visit:' || v_visit::text
         and item->>'rowKind' = 'van' and item->>'rowId' = v_van::text and item->>'kind' = 'service'
     )
  then v_ok := v_ok + 1; else v_fail := v_fail + 1; v_notes := v_notes || ' shared rows ' || v_rows || ';'; end if;
  if (
    select count(distinct item->>'startsAt' || '|' || coalesce(item->>'endsAt', '') || '|' || coalesce(item->>'href', ''))
    from jsonb_array_elements(v_sched->'events') as item
    where item->>'eventKey' = 'visit:' || v_visit::text
  ) = 1
  and exists (
    select 1 from jsonb_array_elements(v_sched->'events') as item
    where item->>'eventKey' = 'visit:' || v_visit::text
      and item->>'startsAt' = '11:00'
      and item->>'endsAt' = '12:30'
      and item->>'durationMinutes' = '90'
      and item->>'label' = 'Service 11:00 · Training Station'
      and item->>'href' = '/service/visits/' || v_visit::text
  ) then
    v_ok := v_ok + 1;
  else
    v_fail := v_fail + 1; v_notes := v_notes || ' shared clock;';
  end if;

  perform public.ops_schedule('2026-11-30', '2027-01-03');
  v_ok := v_ok + 1;

  begin
    perform public.ops_schedule(date '2026-11-01', date '2026-11-01' + 46);
    v_fail := v_fail + 1; v_notes := v_notes || ' long range allowed;';
  exception when others then
    if sqlerrm ilike '%shorter range%' then v_ok := v_ok + 1; else v_fail := v_fail + 1; v_notes := v_notes || ' range ' || sqlerrm || ';'; end if;
  end;

  reset role;
  select count(*) into v_after from svc.visits;
  if v_before = v_after then v_ok := v_ok + 1; else v_fail := v_fail + 1; v_notes := v_notes || ' read wrote visits;'; end if;

  raise exception 'RESULTS ok=% fail=% %', v_ok, v_fail, v_notes;
end
$$;
