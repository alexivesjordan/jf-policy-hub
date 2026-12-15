-- Deletes a throwaway quote, refuses a booked one, and checks grants.
-- Raises RESULTS and rolls back. Run on TEST only.

do $$
declare
  v_ok integer := 0;
  v_fail integer := 0;
  v_notes text := '';
  v_editor uuid;
  v_viewer uuid;
  v_quote uuid;
  v_booked uuid;
  v_install uuid;
  v_resource uuid;
  v_held integer;
  v_audit integer;
  v_left integer;
  v_definer boolean;
  v_path boolean;
  v_anon boolean;
  v_public boolean;
  v_auth boolean;
begin
  select p.id into v_editor
  from public.profiles p
  where p.deleted_at is null and p.is_active and p.access_granted
    and public.workspace_level(p.id, 'sales') = 'edit'
  limit 1;
  select p.id into v_viewer
  from public.profiles p
  where p.deleted_at is null and p.is_active and p.access_granted
    and public.workspace_level(p.id, 'sales') = 'view'
  limit 1;

  if v_editor is null or v_viewer is null then
    raise exception 'RESULTS ok=0 fail=1 missing sales edit or view profile';
  end if;

  select p.prosecdef,
         coalesce(p.proconfig, '{}') @> array['search_path=pg_catalog, ops, core, public']
  into v_definer, v_path
  from pg_proc p
  join pg_namespace n on n.oid = p.pronamespace
  where n.nspname = 'public' and p.proname = 'sales_quote_delete';

  select not has_function_privilege('anon', 'public.sales_quote_delete(uuid)', 'execute'),
         not has_function_privilege('public', 'public.sales_quote_delete(uuid)', 'execute'),
         has_function_privilege('authenticated', 'public.sales_quote_delete(uuid)', 'execute')
  into v_anon, v_public, v_auth;

  if v_definer and v_path and v_anon and v_public and v_auth then
    v_ok := v_ok + 1;
  else
    v_fail := v_fail + 1;
    v_notes := v_notes || ' grants;';
  end if;

  insert into ops.resources (resource_type, name, status)
  values ('installer', 'Quote delete test', 'active')
  returning id into v_resource;

  insert into ops.install_quotes (created_by, order_number, payload, quote_kind, customer_name)
  values (v_editor, 'DEL-OPEN-1', '{"quoteKind":"install"}'::jsonb, 'install', 'Delete test')
  returning id into v_quote;

  insert into ops.install_quotes (created_by, order_number, payload, quote_kind, customer_name)
  values (v_editor, 'DEL-BOOKED-1', '{"quoteKind":"install"}'::jsonb, 'install', 'Booked test')
  returning id into v_booked;

  insert into ops.installs (
    quote_id, order_number, install_price, start_on, end_on, customer_name,
    status, booking_rep_id, crew, van_size, van_count
  ) values (
    v_booked, 'DEL-BOOKED-1', 100, '2026-12-16', '2026-12-16', 'Booked test',
    'form_sent', v_editor, 1, 'small', 1
  ) returning id into v_install;

  insert into ops.install_reservations (install_id, resource_id, day)
  values (v_install, v_resource, '2026-12-16');

  perform set_config('request.jwt.claim.sub', v_viewer::text, true);
  perform set_config('request.jwt.claims', json_build_object('sub', v_viewer, 'role', 'authenticated')::text, true);
  begin
    perform public.sales_quote_delete(v_quote);
    v_fail := v_fail + 1;
    v_notes := v_notes || ' viewer-deleted;';
  exception when others then
    if sqlerrm like '%You cannot delete that quote.%' then
      v_ok := v_ok + 1;
    else
      v_fail := v_fail + 1;
      v_notes := v_notes || ' viewer:' || sqlerrm;
    end if;
  end;

  perform set_config('request.jwt.claim.sub', v_editor::text, true);
  perform set_config('request.jwt.claims', json_build_object('sub', v_editor, 'role', 'authenticated')::text, true);
  begin
    perform public.sales_quote_delete(v_booked);
    v_fail := v_fail + 1;
    v_notes := v_notes || ' booked-deleted;';
  exception when others then
    if sqlerrm like '%already booked%' then
      v_ok := v_ok + 1;
    else
      v_fail := v_fail + 1;
      v_notes := v_notes || ' booked:' || sqlerrm;
    end if;
  end;

  select count(*) into v_held from ops.install_reservations where install_id = v_install;
  if v_held = 1 then
    v_ok := v_ok + 1;
  else
    v_fail := v_fail + 1;
    v_notes := v_notes || ' hold-removed;';
  end if;

  perform public.sales_quote_delete(v_quote);
  select count(*) into v_left from ops.install_quotes where id = v_quote;
  select count(*) into v_audit
  from core.audit_log
  where entity_schema = 'ops'
    and entity_table = 'install_quotes'
    and entity_id = v_quote
    and action = 'delete';
  if v_left = 0 and v_audit = 1 then
    v_ok := v_ok + 1;
  else
    v_fail := v_fail + 1;
    v_notes := v_notes || ' open-delete;';
  end if;

  insert into ops.install_quotes (created_by, order_number, payload, quote_kind, customer_name)
  values (v_editor, 'DEL-REQ-1', '{"quoteKind":"install"}'::jsonb, 'install', 'Request test')
  returning id into v_quote;
  insert into ops.installs (
    quote_id, order_number, install_price, start_on, end_on, customer_name,
    status, booking_rep_id, crew, van_size, van_count
  ) values (
    v_quote, 'DEL-REQ-1', 100, '2026-12-17', '2026-12-17', 'Request test',
    'requested', v_editor, 1, 'small', 1
  ) returning id into v_install;
  insert into ops.install_reservations (install_id, resource_id, day)
  values (v_install, v_resource, '2026-12-17');
  begin
    perform public.sales_quote_delete(v_quote);
    v_fail := v_fail + 1;
    v_notes := v_notes || ' requested-deleted;';
  exception when others then
    if sqlerrm like '%already scheduled as an install%' then
      v_ok := v_ok + 1;
    else
      v_fail := v_fail + 1;
      v_notes := v_notes || ' requested:' || sqlerrm;
    end if;
  end;
  select count(*) into v_held from ops.install_reservations where install_id = v_install;
  if v_held = 1 then
    v_ok := v_ok + 1;
  else
    v_fail := v_fail + 1;
    v_notes := v_notes || ' requested-hold;';
  end if;

  select id into v_quote from ops.service_rate_versions order by effective_on desc limit 1;
  insert into ops.service_quotes (rate_version_id, quote_number, customer_name, prices, audit, created_by)
  values (v_quote, 'DEL-PPM-1', 'PPM test', '{"sites":[]}'::jsonb, '{}'::jsonb, v_editor)
  returning id into v_booked;
  perform public.sales_quote_delete(v_booked);
  select count(*) into v_left from ops.service_quotes where id = v_booked;
  select count(*) into v_audit
  from core.audit_log
  where entity_schema = 'ops' and entity_table = 'service_quotes' and entity_id = v_booked and action = 'delete';
  if v_left = 0 and v_audit = 1 then
    v_ok := v_ok + 1;
  else
    v_fail := v_fail + 1;
    v_notes := v_notes || ' ppm-delete;';
  end if;

  raise exception 'RESULTS ok=% fail=% %', v_ok, v_fail, v_notes;
end
$$;
