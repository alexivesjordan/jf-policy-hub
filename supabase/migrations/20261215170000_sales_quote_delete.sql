-- Delete a Sales quote that has not been booked or scheduled.
-- Quotes have no deleted_at. Expired drafts are already hard-deleted by
-- install_purge_expired_quotes, so this hard-deletes too and writes core.audit_log.
-- A quote that is already an install is kept, and so are its resource holds.
-- Rollback: supabase/rollbacks/20261215170000_sales_quote_delete_down.sql

-- quote_kind is the create-dropdown value (install, ppm, combined).
-- Rows saved before that key was written still have it on the column.
update ops.install_quotes
set payload = jsonb_set(payload, '{quoteKind}', to_jsonb(quote_kind), true)
where jsonb_typeof(payload) = 'object'
  and quote_kind in ('install', 'ppm', 'combined')
  and payload->>'quoteKind' is distinct from quote_kind;

create or replace function ops.sales_quote_booked_error(p_status text)
returns void
language plpgsql
stable
set search_path = pg_catalog
as $$
begin
  if p_status is null then
    return;
  end if;
  if p_status in ('scheduled', 'requested') then
    raise exception 'app: That quote is already scheduled as an install.';
  end if;
  if p_status in (
    'booked', 'form_sent', 'form_done', 'awaiting_access', 'ready',
    'qc', 'in_progress', 'awaiting_feedback'
  ) then
    raise exception 'app: That quote is already booked.';
  end if;
  raise exception 'app: That quote is already an install.';
end;
$$;

revoke all on function ops.sales_quote_booked_error(text) from public, anon, authenticated;

create or replace function public.sales_quote_read(p_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = pg_catalog, ops, public
as $$
declare
  v_quote ops.install_quotes%rowtype;
  v_install ops.installs%rowtype;
  v_service jsonb;
  v_assignee uuid;
  v_name text;
  v_status text;
  v_can_delete boolean;
begin
  perform ops.sales_quote_can_read();
  v_can_delete := public.workspace_can('sales', 'edit');
  select * into v_quote from ops.install_quotes where id = p_id;
  if v_quote.id is not null then
    select * into v_install
    from ops.installs
    where id = coalesce(
      v_quote.install_id,
      (select latest.id from ops.installs latest where latest.quote_id = v_quote.id order by latest.created_at desc limit 1)
    );
    v_status := ops.sales_quote_status(v_install.status, v_quote.expires_at);
    v_assignee := coalesce(v_quote.owner_user_id, v_quote.created_by);
    select nullif(btrim(full_name), '') into v_name from public.profiles where id = v_assignee;
    if coalesce(v_quote.payload->>'serviceQuoteId', '') ~* '^[0-9a-f-]{36}$' then
      select jsonb_build_object('id', s.id, 'sites', coalesce(s.prices->'sites', '[]'::jsonb))
      into v_service
      from ops.service_quotes s
      where s.id = (v_quote.payload->>'serviceQuoteId')::uuid;
    end if;
    return jsonb_build_object(
      'id', v_quote.id,
      'orderNumber', v_quote.order_number,
      'customerName', coalesce(v_quote.customer_name, ''),
      'orderValue', v_quote.order_value,
      'installPrice', v_quote.install_price,
      'orderWeight', v_quote.order_weight,
      'createdAt', v_quote.created_at,
      'status', v_status,
      'assigneeId', v_assignee,
      'assigneeName', coalesce(v_name, ''),
      'installId', v_install.id,
      'kind', v_quote.quote_kind,
      'source', 'install',
      'access', v_quote.access_answers,
      'warranty', v_quote.payload->'warranty',
      'service', v_service,
      'contactEmail', nullif(btrim(coalesce(v_quote.payload->>'contactEmail', '')), ''),
      'installDays', greatest(coalesce(ops.quote_numeric(v_quote.payload->>'totalDays')::integer, 1), 1),
      'localSite', ops.install_quote_is_local(v_quote.payload),
      'siteAddress', nullif(btrim(coalesce(v_quote.payload->>'siteAddress', '')), ''),
      'segment', nullif(btrim(coalesce(v_quote.payload->>'segment', '')), ''),
      'canBook', public.workspace_can('sales', 'edit')
        and (
          v_quote.created_by = auth.uid()
          or v_quote.owner_user_id = auth.uid()
          or public.workspace_is_admin()
          or public.workspace_can('operations', 'edit')
        )
        and (v_install.id is null or v_install.status in ('cancelled', 'completed')),
      'canDelete', v_can_delete
    );
  end if;

  select jsonb_build_object(
    'id', s.id,
    'orderNumber', s.quote_number,
    'customerName', coalesce(s.customer_name, ''),
    'orderValue', ops.quote_numeric(s.audit->>'goodsNetFromLines'),
    'installPrice', null,
    'orderWeight', null,
    'createdAt', s.created_at,
    'status', 'quoted',
    'assigneeId', s.created_by,
    'assigneeName', coalesce(nullif(btrim(p.full_name), ''), ''),
    'installId', null,
    'kind', 'ppm',
    'source', 'service',
    'access', null,
    'warranty', null,
    'service', jsonb_build_object('id', s.id, 'sites', coalesce(s.prices->'sites', '[]'::jsonb)),
    'contactEmail', null,
    'installDays', null,
    'localSite', false,
    'siteAddress', null,
    'segment', null,
    'canBook', false,
    'canDelete', v_can_delete
  )
  into v_service
  from ops.service_quotes s
  left join public.profiles p on p.id = s.created_by
  where s.id = p_id;
  return v_service;
end;
$$;

revoke all on function public.sales_quote_read(uuid) from public, anon;
grant execute on function public.sales_quote_read(uuid) to authenticated, service_role;

create or replace function public.sales_quote_delete(p_id uuid)
returns void
language plpgsql
security definer
set search_path = pg_catalog, ops, core, public
as $$
declare
  v_quote ops.install_quotes%rowtype;
  v_service ops.service_quotes%rowtype;
  v_install ops.installs%rowtype;
  v_service_id uuid;
begin
  if auth.uid() is null then
    raise exception 'app: You need to be signed in.';
  end if;
  if not public.workspace_can('sales', 'edit') then
    raise exception 'app: You cannot delete that quote.';
  end if;

  select * into v_quote from ops.install_quotes where id = p_id for update;
  if v_quote.id is not null then
    select * into v_install
    from ops.installs
    where id = v_quote.install_id
       or quote_id = v_quote.id
    order by created_at desc
    limit 1
    for update;
    if v_install.id is not null then
      perform ops.sales_quote_booked_error(v_install.status);
    end if;

    -- Holds live on the install. A quote with no install has none.
    -- Drop leftovers that point at an install id the quote still stores
    -- after that install row is already gone.
    if v_quote.install_id is not null and v_install.id is null then
      delete from ops.install_reservations where install_id = v_quote.install_id;
    end if;

    if coalesce(v_quote.payload->>'serviceQuoteId', '') ~* '^[0-9a-f-]{36}$' then
      v_service_id := (v_quote.payload->>'serviceQuoteId')::uuid;
      if not exists (select 1 from ops.installs i where i.service_quote_id = v_service_id)
         and not exists (
           select 1 from ops.install_quotes other
           where other.id <> v_quote.id
             and other.payload->>'serviceQuoteId' = v_service_id::text
         )
      then
        select * into v_service from ops.service_quotes where id = v_service_id for update;
        if v_service.id is not null then
          insert into core.audit_log (
            actor_id, module_id, entity_schema, entity_table, entity_id,
            action, old_value, details
          ) values (
            auth.uid(), 'sales', 'ops', 'service_quotes', v_service.id,
            'delete',
            jsonb_build_object(
              'orderNumber', v_service.quote_number,
              'quoteKind', 'ppm',
              'customerName', v_service.customer_name
            ),
            jsonb_build_object('source', 'sales_quote_delete', 'parentQuoteId', v_quote.id)
          );
          delete from core.notifications
          where entity_schema = 'ops' and entity_table = 'service_quotes' and entity_id = v_service.id;
          delete from core.tasks
          where entity_schema = 'ops' and entity_table = 'service_quotes' and entity_id = v_service.id;
          delete from ops.service_quotes where id = v_service.id;
        end if;
      end if;
    end if;

    insert into core.audit_log (
      actor_id, module_id, entity_schema, entity_table, entity_id,
      action, old_value, details
    ) values (
      auth.uid(), 'sales', 'ops', 'install_quotes', v_quote.id,
      'delete',
      jsonb_build_object(
        'orderNumber', v_quote.order_number,
        'quoteKind', v_quote.quote_kind,
        'customerName', v_quote.customer_name
      ),
      jsonb_build_object('source', 'sales_quote_delete')
    );
    delete from core.notifications
    where entity_schema = 'ops' and entity_table = 'install_quotes' and entity_id = v_quote.id;
    delete from core.tasks
    where entity_schema = 'ops' and entity_table = 'install_quotes' and entity_id = v_quote.id;
    delete from ops.install_quotes where id = v_quote.id;
    return;
  end if;

  select * into v_service from ops.service_quotes where id = p_id for update;
  if v_service.id is null then
    raise exception 'app: That quote was not found.';
  end if;
  if exists (
    select 1 from ops.install_quotes q
    where q.payload->>'serviceQuoteId' = v_service.id::text
  ) then
    raise exception 'app: That quote is part of an install quote.';
  end if;
  select * into v_install
  from ops.installs
  where service_quote_id = v_service.id
  order by created_at desc
  limit 1
  for update;
  if v_install.id is not null then
    perform ops.sales_quote_booked_error(v_install.status);
  end if;

  insert into core.audit_log (
    actor_id, module_id, entity_schema, entity_table, entity_id,
    action, old_value, details
  ) values (
    auth.uid(), 'sales', 'ops', 'service_quotes', v_service.id,
    'delete',
    jsonb_build_object(
      'orderNumber', v_service.quote_number,
      'quoteKind', 'ppm',
      'customerName', v_service.customer_name
    ),
    jsonb_build_object('source', 'sales_quote_delete')
  );
  delete from core.notifications
  where entity_schema = 'ops' and entity_table = 'service_quotes' and entity_id = v_service.id;
  delete from core.tasks
  where entity_schema = 'ops' and entity_table = 'service_quotes' and entity_id = v_service.id;
  delete from ops.service_quotes where id = v_service.id;
end;
$$;

comment on function public.sales_quote_delete(uuid) is
  'Hard-deletes a Sales quote for someone with sales edit. Refuses a quote that is already booked or scheduled as an install, and leaves that install''s resource holds in place.';

revoke all on function public.sales_quote_delete(uuid) from public, anon;
grant execute on function public.sales_quote_delete(uuid) to authenticated, service_role;
