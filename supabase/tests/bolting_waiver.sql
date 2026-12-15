-- Bolting waiver token, signature, and access-answer rules.
-- Raises RESULTS and rolls back. Run on TEST only. Not for production.

do $$
declare
  v_editor uuid := gen_random_uuid();
  v_none uuid := gen_random_uuid();
  v_quote uuid;
  v_install uuid;
  v_other_install uuid;
  v_ok integer := 0;
  v_fail integer := 0;
  v_notes text := '';
  v_ready boolean;
  v_saved uuid;
  v_again uuid;
  v_seen jsonb;
  v_prepared jsonb;
  v_preview jsonb;
  v_signed jsonb;
  v_hash text := repeat('ab', 32);
  v_next text := repeat('cd', 32);
  v_expired text := repeat('ef', 32);
  v_body text := 'Signed body for the test.';
  v_sha text := repeat('12', 32);
  v_stored text;
  v_prior text;
begin
  v_ready := ops.access_answers_ready('{"groundFloor":"yes","parking":"no","accessPoint":"double_door","kitBolted":"yes"}'::jsonb)
    and ops.access_answers_ready('{"groundFloor":"yes","parking":"yes","distance":"12","paid":"no","accessPoint":"single_door","kitBolted":"no","otherMode":"text","otherText":"Timed access"}'::jsonb)
    and not ops.access_answers_ready('{"groundFloor":"yes","parking":"no","accessPoint":"double_door","otherMode":"none"}'::jsonb);
  if v_ready then
    v_ok := v_ok + 1;
  else
    v_fail := v_fail + 1;
    v_notes := v_notes || ' ready;';
  end if;

  if exists (
    select 1 from ops.bolting_waiver_template
    where id = 1 and version = 1 and body like '%[PLACEHOLDER] Bolting-down waiver.%'
  ) and (
    select c.relrowsecurity
    from pg_class c
    join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'ops' and c.relname = 'install_bolting_waivers'
  ) then
    v_ok := v_ok + 1;
  else
    v_fail := v_fail + 1;
    v_notes := v_notes || ' template;';
  end if;

  if has_function_privilege('anon', 'public.bolting_waiver_preview(text)', 'execute')
     or has_function_privilege('authenticated', 'public.bolting_waiver_preview(text)', 'execute')
     or has_function_privilege('anon', 'public.bolting_waiver_sign(text,text,boolean,text,text)', 'execute')
     or has_function_privilege('authenticated', 'public.bolting_waiver_sign(text,text,boolean,text,text)', 'execute')
     or not has_function_privilege('service_role', 'public.bolting_waiver_preview(text)', 'execute')
  then
    v_fail := v_fail + 1;
    v_notes := v_notes || ' grants;';
  else
    v_ok := v_ok + 1;
  end if;

  begin
    execute 'set local role anon';
    perform 1 from ops.install_bolting_waivers;
    v_fail := v_fail + 1;
    v_notes := v_notes || ' anon-read;';
  exception when insufficient_privilege then
    v_ok := v_ok + 1;
  end;
  reset role;

  perform set_config('orbit.profile_sync', 'on', true);
  insert into auth.users (
    instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
    raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
    confirmation_token, email_change, email_change_token_new, recovery_token
  )
  select '00000000-0000-0000-0000-000000000000', id, 'authenticated', 'authenticated',
         'waiver-' || id::text || '@example.com', '', now(),
         '{"provider":"email","providers":["email"]}'::jsonb, '{}'::jsonb, now(), now(), '', '', '', ''
  from (values (v_editor), (v_none)) as people(id);

  update public.profiles
  set role = 'staff', workspace_role = 'member', access_mode = 'custom', access_granted = true, is_active = true
  where id in (v_editor, v_none);
  insert into public.pulse_grants (profile_id, module_id, level)
  values (v_editor, 'sales', 'edit')
  on conflict (profile_id, module_id) do update set level = excluded.level;
  delete from public.pulse_grants
  where profile_id = v_none and module_id in ('sales', 'operations');

  insert into ops.install_quotes (created_by, order_number, payload, access_answers, customer_name, quote_kind)
  values (
    v_editor,
    'WV-KEEP-1',
    jsonb_build_object(
      'customerName', 'Keep Other',
      'accessAnswers', jsonb_build_object(
        'groundFloor', 'yes', 'parking', 'no', 'accessPoint', 'double_door',
        'kitBolted', 'no', 'otherMode', 'text', 'otherText', 'Height barrier'
      )
    ),
    jsonb_build_object(
      'groundFloor', 'yes', 'parking', 'no', 'accessPoint', 'double_door',
      'kitBolted', 'no', 'otherMode', 'text', 'otherText', 'Height barrier'
    ),
    'Keep Other',
    'install'
  );

  perform set_config('request.jwt.claim.sub', v_editor::text, true);
  perform set_config('request.jwt.claims', json_build_object('sub', v_editor, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
  v_saved := public.install_save_quote(
    'WV-KEEP-1',
    jsonb_build_object(
      'customerName', 'Keep Other',
      'accessAnswers', jsonb_build_object(
        'groundFloor', 'yes', 'parking', 'no', 'accessPoint', 'double_door', 'kitBolted', 'yes'
      )
    )
  );
  reset role;
  select access_answers->>'otherText' into v_stored from ops.install_quotes where id = v_saved;
  if v_stored = 'Height barrier' and (select access_answers->>'kitBolted' from ops.install_quotes where id = v_saved) = 'yes' then
    v_ok := v_ok + 1;
  else
    v_fail := v_fail + 1;
    v_notes := v_notes || ' keep ' || coalesce(v_stored, 'null') || ';';
  end if;

  insert into ops.install_quotes (created_by, order_number, payload, access_answers, customer_name, quote_kind)
  values (
    v_editor, 'WV-YES-1', '{}'::jsonb,
    '{"groundFloor":"yes","parking":"no","accessPoint":"double_door","kitBolted":"yes"}'::jsonb,
    'Harbour Gym', 'install'
  )
  returning id into v_quote;

  insert into ops.installs (
    quote_id, order_number, install_price, start_on, end_on, customer_name, site_address,
    status, booking_rep_id, crew, van_size, van_count
  ) values (
    v_quote, 'WV-YES-1', 100, current_date, current_date, 'Harbour Gym', '1 Quay Street',
    'form_sent', v_editor, 1, 'small', 1
  ) returning id into v_install;

  insert into ops.install_quotes (created_by, order_number, payload, access_answers, customer_name, quote_kind)
  values (
    v_editor, 'WV-NO-1', '{}'::jsonb,
    '{"groundFloor":"yes","parking":"no","accessPoint":"double_door","kitBolted":"no"}'::jsonb,
    'No Bolts', 'install'
  )
  returning id into v_again;

  insert into ops.installs (
    quote_id, order_number, install_price, start_on, end_on, customer_name,
    status, booking_rep_id, crew, van_size, van_count
  ) values (
    v_again, 'WV-NO-1', 100, current_date, current_date, 'No Bolts',
    'form_sent', v_editor, 1, 'small', 1
  ) returning id into v_other_install;

  perform set_config('request.jwt.claim.sub', v_none::text, true);
  perform set_config('request.jwt.claims', json_build_object('sub', v_none, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
  begin
    perform public.install_bolting_waiver(v_install);
    v_fail := v_fail + 1;
    v_notes := v_notes || ' none-read;';
  exception when others then
    if sqlerrm ilike '%cannot see that install%' then
      v_ok := v_ok + 1;
    else
      v_fail := v_fail + 1;
      v_notes := v_notes || ' none:' || sqlerrm || ';';
    end if;
  end;

  perform set_config('request.jwt.claim.sub', v_editor::text, true);
  perform set_config('request.jwt.claims', json_build_object('sub', v_editor, 'role', 'authenticated')::text, true);
  v_prepared := public.bolting_waiver_prepare(v_other_install, false);
  v_seen := public.bolting_waiver_prepare(v_install, false);
  if v_prepared->>'action' = 'not_required' and v_seen->>'action' = 'not_sent' and v_seen->>'detail' = 'No customer email' then
    v_ok := v_ok + 1;
  else
    v_fail := v_fail + 1;
    v_notes := v_notes || ' prepare ' || coalesce(v_prepared::text, '') || ' ' || coalesce(v_seen::text, '') || ';';
  end if;
  reset role;

  update ops.installs set contact_email = 'customer@example.com' where id = v_install;
  perform set_config('request.jwt.claim.sub', v_editor::text, true);
  perform set_config('request.jwt.claims', json_build_object('sub', v_editor, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
  v_prepared := public.bolting_waiver_prepare(v_install, false);
  if v_prepared->>'action' = 'send'
     and v_prepared->>'email' = 'customer@example.com'
     and v_prepared->>'customerName' = 'Harbour Gym'
     and v_prepared->>'templateBody' like '%{{customerName}}%'
  then
    v_ok := v_ok + 1;
  else
    v_fail := v_fail + 1;
    v_notes := v_notes || ' send ' || coalesce(v_prepared::text, '') || ';';
  end if;

  perform public.bolting_waiver_stage(v_install, v_hash, v_body, v_sha, 1, now() + interval '30 days');
  perform public.bolting_waiver_mark(v_install, true, null);
  perform public.bolting_waiver_stage(v_install, v_next, v_body, v_sha, 1, now() + interval '30 days');
  perform public.bolting_waiver_mark(v_install, false, 'Email was not sent');
  reset role;
  select token_hash, prior_token_hash into v_stored, v_prior from ops.install_bolting_waivers where install_id = v_install;
  if v_stored = v_hash and v_prior is null and (
    select status from ops.install_bolting_waivers where install_id = v_install
  ) = 'sent' then
    v_ok := v_ok + 1;
  else
    v_fail := v_fail + 1;
    v_notes := v_notes || ' restore ' || coalesce(v_stored, 'null') || ';';
  end if;

  v_preview := public.bolting_waiver_preview(v_hash);
  if v_preview->>'state' = 'open' and v_preview->>'body' = v_body and v_preview->>'version' = '1' then
    v_ok := v_ok + 1;
  else
    v_fail := v_fail + 1;
    v_notes := v_notes || ' preview ' || coalesce(v_preview::text, '') || ';';
  end if;

  begin
    perform public.bolting_waiver_sign(v_hash, 'Alex Jordan', false, '203.0.113.8', 'TestAgent');
    v_fail := v_fail + 1;
    v_notes := v_notes || ' no-agree;';
  exception when others then
    if sqlerrm ilike '%Agree to the waiver%' then
      v_ok := v_ok + 1;
    else
      v_fail := v_fail + 1;
      v_notes := v_notes || ' agree:' || sqlerrm || ';';
    end if;
  end;

  begin
    perform public.bolting_waiver_sign(v_hash, 'Alex', true, '203.0.113.8', 'TestAgent');
    v_fail := v_fail + 1;
    v_notes := v_notes || ' short-name;';
  exception when others then
    if sqlerrm ilike '%full name%' then
      v_ok := v_ok + 1;
    else
      v_fail := v_fail + 1;
      v_notes := v_notes || ' name:' || sqlerrm || ';';
    end if;
  end;

  v_signed := public.bolting_waiver_sign(v_hash, 'Alex Jordan', true, '203.0.113.8', 'TestAgent');
  v_preview := public.bolting_waiver_preview(v_hash);
  select signer_ip || '|' || signer_user_agent || '|' || body_sha256 into v_stored
  from ops.install_bolting_waivers where install_id = v_install;
  if v_signed->>'signerName' = 'Alex Jordan'
     and v_signed->>'orderNumber' = 'WV-YES-1'
     and v_signed->>'installId' = v_install::text
     and v_preview->>'state' = 'signed'
     and v_stored = '203.0.113.8|TestAgent|' || v_sha
  then
    v_ok := v_ok + 1;
  else
    v_fail := v_fail + 1;
    v_notes := v_notes || ' signed ' || coalesce(v_stored, '') || ';';
  end if;

  begin
    perform public.bolting_waiver_sign(v_hash, 'Alex Jordan', true, '203.0.113.9', 'TestAgent');
    v_fail := v_fail + 1;
    v_notes := v_notes || ' twice;';
  exception when others then
    if sqlerrm ilike '%already signed%' then
      v_ok := v_ok + 1;
    else
      v_fail := v_fail + 1;
      v_notes := v_notes || ' twice:' || sqlerrm || ';';
    end if;
  end;

  perform set_config('request.jwt.claim.sub', v_editor::text, true);
  perform set_config('request.jwt.claims', json_build_object('sub', v_editor, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
  begin
    perform public.bolting_waiver_stage(v_install, repeat('99', 32), v_body, v_sha, 1, now() + interval '30 days');
    v_fail := v_fail + 1;
    v_notes := v_notes || ' restage;';
  exception when others then
    if sqlerrm ilike '%already signed%' then
      v_ok := v_ok + 1;
    else
      v_fail := v_fail + 1;
      v_notes := v_notes || ' restage:' || sqlerrm || ';';
    end if;
  end;
  reset role;

  update ops.install_bolting_waivers
  set status = 'sent',
      signed_at = null,
      signer_name = null,
      signer_ip = null,
      signer_user_agent = null,
      token_hash = v_expired,
      token_expires_at = now() - interval '1 day',
      body_text = v_body,
      body_sha256 = v_sha
  where install_id = v_other_install;
  v_preview := public.bolting_waiver_preview(v_expired);
  if v_preview->>'state' = 'invalid' then
    v_ok := v_ok + 1;
  else
    v_fail := v_fail + 1;
    v_notes := v_notes || ' expired ' || coalesce(v_preview::text, '') || ';';
  end if;
  begin
    perform public.bolting_waiver_sign(v_expired, 'Alex Jordan', true, '203.0.113.8', 'TestAgent');
    v_fail := v_fail + 1;
    v_notes := v_notes || ' expired-sign;';
  exception when others then
    if sqlerrm ilike '%expired%' then
      v_ok := v_ok + 1;
    else
      v_fail := v_fail + 1;
      v_notes := v_notes || ' expired-sign:' || sqlerrm || ';';
    end if;
  end;

  if public.bolting_waiver_preview(repeat('00', 32))->>'state' = 'invalid' then
    v_ok := v_ok + 1;
  else
    v_fail := v_fail + 1;
    v_notes := v_notes || ' unknown;';
  end if;

  begin
    perform public.bolting_waiver_store_document(v_hash, 'other/signed.pdf');
    v_fail := v_fail + 1;
    v_notes := v_notes || ' bad-path;';
  exception when others then
    if sqlerrm ilike '%could not be stored%' then
      v_ok := v_ok + 1;
    else
      v_fail := v_fail + 1;
      v_notes := v_notes || ' path:' || sqlerrm || ';';
    end if;
  end;
  perform public.bolting_waiver_store_document(v_hash, v_install::text || '/signed.pdf');
  if (
    select document_bucket = 'bolting-waivers' and document_path = v_install::text || '/signed.pdf'
    from ops.install_bolting_waivers where install_id = v_install
  ) and exists (
    select 1 from storage.buckets where id = 'bolting-waivers' and public = false
  ) then
    v_ok := v_ok + 1;
  else
    v_fail := v_fail + 1;
    v_notes := v_notes || ' document;';
  end if;

  insert into storage.objects (bucket_id, name, metadata)
  values ('bolting-waivers', v_install::text || '/signed.pdf', '{"mimetype":"application/pdf","size":128}'::jsonb);

  perform set_config('request.jwt.claim.sub', v_none::text, true);
  perform set_config('request.jwt.claims', json_build_object('sub', v_none, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
  if ops.can_read_install(v_install) then
    v_fail := v_fail + 1;
    v_notes := v_notes || ' none-can;';
  else
    v_ok := v_ok + 1;
  end if;
  if (select count(*) from storage.objects where bucket_id = 'bolting-waivers') = 0 then
    v_ok := v_ok + 1;
  else
    v_fail := v_fail + 1;
    v_notes := v_notes || ' none-file;';
  end if;

  perform set_config('request.jwt.claim.sub', v_editor::text, true);
  perform set_config('request.jwt.claims', json_build_object('sub', v_editor, 'role', 'authenticated')::text, true);
  if ops.can_read_install(v_install)
     and (select count(*) from storage.objects where bucket_id = 'bolting-waivers' and name = v_install::text || '/signed.pdf') = 1
  then
    v_ok := v_ok + 1;
  else
    v_fail := v_fail + 1;
    v_notes := v_notes || ' editor-file;';
  end if;
  reset role;

  execute 'set local role anon';
  if (select count(*) from storage.objects where bucket_id = 'bolting-waivers') = 0 then
    v_ok := v_ok + 1;
  else
    v_fail := v_fail + 1;
    v_notes := v_notes || ' anon-file;';
  end if;
  reset role;

  raise exception 'RESULTS ok=% fail=% %', v_ok, v_fail, v_notes;
end
$$;
