-- Tender register RLS, guards and seed. Raises RESULTS and rolls back.
-- Run as a role that can insert auth.users. Do not run on production.

do $$
declare
  v_editor uuid := gen_random_uuid();
  v_viewer uuid := gen_random_uuid();
  v_none uuid := gen_random_uuid();
  v_opp uuid;
  v_planning uuid;
  v_tender uuid;
  v_custom uuid;
  v_count integer;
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
         'tenders-' || id::text || '@jordanfitness.com', '', now(),
         '{"provider":"email","providers":["email"]}'::jsonb, '{}'::jsonb, now(), now(), '', '', '', ''
  from (values (v_editor), (v_viewer), (v_none)) as people(id);

  update public.profiles
  set role = 'staff', workspace_role = 'member', access_granted = true, is_active = true, access_mode = 'custom'
  where id in (v_editor, v_viewer, v_none);

  insert into public.module_access (profile_id, module_id, enabled, access_level)
  values
    (v_editor, 'sales', true, 'edit'),
    (v_viewer, 'sales', true, 'view'),
    (v_none, 'sales', false, 'none')
  on conflict (profile_id, module_id) do update
    set enabled = excluded.enabled, access_level = excluded.access_level;

  insert into public.radar_opportunities (source, notice_id, title, buyer, url, description, opportunity_type)
  values ('find-a-tender', 'tender-test-notice', 'Gym equipment', 'Example Council', 'https://www.find-tender.service.gov.uk/Notice/tender-test', 'Gym kit', 'tender')
  returning id into v_opp;

  insert into public.radar_opportunities (source, notice_id, title, buyer, url, description, opportunity_type)
  values ('planit', 'tender-test-planning', 'New gym', 'Example Council', 'https://www.planit.org.uk/tender-test-planning', 'Planning', 'planning')
  returning id into v_planning;

  if (select count(*) from public.bid_library_items where seed_key is not null) = 26 then
    v_ok := v_ok + 1;
  else
    v_fail := v_fail + 1; v_notes := v_notes || ' seed count;';
  end if;

  if (
    select count(*) from pg_class
    where relname in ('tenders', 'tender_reminders', 'bid_library_items', 'tender_library_links')
      and relrowsecurity
  ) = 4 then v_ok := v_ok + 1; else v_fail := v_fail + 1; v_notes := v_notes || ' rls;'; end if;

  if (
    select count(*) from pg_proc
    where pronamespace = 'public'::regnamespace
      and proname in ('tender_guard', 'bid_library_guard')
      and 'search_path=public' = any (proconfig)
  ) = 2 then v_ok := v_ok + 1; else v_fail := v_fail + 1; v_notes := v_notes || ' search_path;'; end if;

  if not has_table_privilege('anon', 'public.tenders', 'SELECT')
    and not has_table_privilege('anon', 'public.bid_library_items', 'SELECT')
    and exists (select 1 from storage.buckets where id = 'bid-library' and public = false)
  then v_ok := v_ok + 1; else v_fail := v_fail + 1; v_notes := v_notes || ' anon or bucket;'; end if;

  perform set_config('request.jwt.claim.sub', v_editor::text, true);
  perform set_config('request.jwt.claims', json_build_object('sub', v_editor, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';

  insert into public.tenders (name, buyer, stage, assignee_id, potential_value, submission_deadline, source_kind, radar_opportunity_id, source_url)
  values ('Gym equipment', 'Example Council', 'to_bid', v_editor, 250000, date '2026-12-20', 'radar', v_opp, 'https://www.find-tender.service.gov.uk/Notice/tender-test')
  returning id into v_tender;
  if v_tender is not null then v_ok := v_ok + 1; else v_fail := v_fail + 1; v_notes := v_notes || ' insert;'; end if;

  if exists (select 1 from public.tender_policy_matches() where title ilike '%health%safety%')
    and not exists (select 1 from public.tender_policy_matches() where title = 'Fire Safety')
  then v_ok := v_ok + 1; else v_fail := v_fail + 1; v_notes := v_notes || ' policy match;'; end if;

  begin
    insert into public.tenders (name, buyer, source_kind, radar_opportunity_id)
    values ('Duplicate', 'Example Council', 'radar', v_opp);
    v_fail := v_fail + 1; v_notes := v_notes || ' duplicate allowed;';
  exception when unique_violation then
    v_ok := v_ok + 1;
  end;

  begin
    insert into public.tenders (name, buyer, source_kind, radar_opportunity_id)
    values ('Planning', 'Example Council', 'radar', v_planning);
    v_fail := v_fail + 1; v_notes := v_notes || ' planning tracked;';
  exception when others then
    if sqlerrm ilike '%tender notice%' then v_ok := v_ok + 1; else v_fail := v_fail + 1; v_notes := v_notes || ' planning ' || sqlerrm || ';'; end if;
  end;

  begin
    insert into public.tenders (name, source_kind) values ('Portal', 'portal');
    v_fail := v_fail + 1; v_notes := v_notes || ' portal without url;';
  exception when others then
    if sqlerrm ilike '%https%' then v_ok := v_ok + 1; else v_fail := v_fail + 1; v_notes := v_notes || ' portal ' || sqlerrm || ';'; end if;
  end;

  begin
    delete from public.bid_library_items where seed_key = 'policy-health-safety';
    v_fail := v_fail + 1; v_notes := v_notes || ' seed deleted;';
  exception when others then
    if sqlerrm ilike '%starter document%' then v_ok := v_ok + 1; else v_fail := v_fail + 1; v_notes := v_notes || ' seed ' || sqlerrm || ';'; end if;
  end;

  insert into public.bid_library_items (group_key, title, status) values ('credentials', 'Extra certificate', 'draft') returning id into v_custom;
  delete from public.bid_library_items where id = v_custom;
  if not exists (select 1 from public.bid_library_items where id = v_custom) then v_ok := v_ok + 1; else v_fail := v_fail + 1; v_notes := v_notes || ' custom delete;'; end if;

  begin
    insert into public.tender_reminders (tender_id, kind, notified_user_id) values (v_tender, 'deadline_7', v_editor);
    v_fail := v_fail + 1; v_notes := v_notes || ' reminder insert;';
  exception when insufficient_privilege then
    v_ok := v_ok + 1;
  end;

  reset role;
  perform set_config('request.jwt.claim.sub', v_viewer::text, true);
  perform set_config('request.jwt.claims', json_build_object('sub', v_viewer, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
  select count(*) into v_count from public.tenders where id = v_tender;
  if v_count = 1 then v_ok := v_ok + 1; else v_fail := v_fail + 1; v_notes := v_notes || ' viewer read ' || v_count || ';'; end if;
  begin
    insert into public.tenders (name, buyer) values ('Viewer bid', 'Council');
    v_fail := v_fail + 1; v_notes := v_notes || ' viewer wrote;';
  exception when others then
    if sqlerrm ilike '%row-level security%' then v_ok := v_ok + 1; else v_fail := v_fail + 1; v_notes := v_notes || ' viewer ' || sqlerrm || ';'; end if;
  end;

  reset role;
  perform set_config('request.jwt.claim.sub', v_none::text, true);
  perform set_config('request.jwt.claims', json_build_object('sub', v_none, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
  select count(*) into v_count from public.tenders where id = v_tender;
  if v_count = 0 then v_ok := v_ok + 1; else v_fail := v_fail + 1; v_notes := v_notes || ' stranger ' || v_count || ';'; end if;

  reset role;
  execute 'set local role anon';
  begin
    select count(*) into v_count from public.tenders;
    v_fail := v_fail + 1; v_notes := v_notes || ' anon read;';
  exception when insufficient_privilege then
    v_ok := v_ok + 1;
  end;

  raise exception 'RESULTS ok=% fail=% %', v_ok, v_fail, v_notes;
end
$$;
