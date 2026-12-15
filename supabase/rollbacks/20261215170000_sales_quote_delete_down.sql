-- Removes quote delete. Restores sales_quote_read without canDelete.
-- Does not delete quote rows. A quoteKind key written onto the payload stays.
-- Resource holds are not changed.

drop function if exists public.sales_quote_delete(uuid);
drop function if exists ops.sales_quote_booked_error(text);

create or replace function public.sales_quote_read(p_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ops, public
as $$
declare
  v_quote ops.install_quotes%rowtype;
  v_install ops.installs%rowtype;
  v_service jsonb;
  v_assignee uuid;
  v_name text;
  v_status text;
begin
  perform ops.sales_quote_can_read();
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
        and (v_install.id is null or v_install.status in ('cancelled', 'completed'))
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
    'canBook', false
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
