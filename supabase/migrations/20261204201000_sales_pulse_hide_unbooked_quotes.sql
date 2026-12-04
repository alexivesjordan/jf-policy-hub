-- Sales overview no longer lists unbooked quotes.
-- Replaces public.sales_pulse only. No rows are deleted.
-- Rollback: supabase/release/sales-pulse-hide-quotes/rollback.sql
-- (the previous function from 20261114120000_sales_pulse.sql).

create or replace function public.sales_pulse(p_rep uuid default null)
returns jsonb
language plpgsql
stable
security definer
set search_path = ops, public
as $$
declare
  v_admin boolean := public.workspace_is_admin();
  v_rep uuid;
  v_today date := (timezone('Europe/London', now()))::date;
  v_week_start date;
  v_week_end date;
begin
  if not (
    v_admin
    or public.workspace_can('sales', 'view')
    or public.workspace_can('operations', 'view')
  ) then
    raise exception 'app: You cannot see sales.';
  end if;

  v_week_start := v_today - (extract(isodow from v_today)::integer - 1);
  v_week_end := v_week_start + 4;
  v_rep := case when v_admin then p_rep else auth.uid() end;

  return jsonb_build_object(
    'admin', v_admin,
    'repId', v_rep,
    'reps', case when v_admin then coalesce((
      select jsonb_agg(person order by person->>'name')
      from (
        select jsonb_build_object(
          'id', p.id,
          'name', coalesce(nullif(btrim(p.full_name), ''), p.email)
        ) as person
        from public.profiles p
        where p.is_active
          and p.access_granted
          and public.workspace_level(p.id, 'sales') in ('view', 'edit')
      ) listed
    ), '[]'::jsonb) else '[]'::jsonb end,
    -- Quote-only rows are private drafts, not work to book. Booking allocates
    -- engineers and vans in the same transaction, so there is no booked-but-unallocated list.
    'waiting', '[]'::jsonb,
    'replies', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', i.id,
        'kind', 'install',
        'orderNumber', i.order_number,
        'customerName', i.customer_name,
        'awaiting', (
          select count(*) from ops.subcontractor_threads open
          where open.install_id = i.id and open.status in ('queued', 'sent')
        )
      ) order by i.order_number)
      from ops.installs i
      where i.status <> 'cancelled'
        and i.archived_at is null
        and (v_rep is null or i.booking_rep_id = v_rep)
        and exists (
          select 1 from ops.subcontractor_threads t
          where t.install_id = i.id and t.status in ('queued', 'sent')
        )
    ), '[]'::jsonb),
    'access', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', i.id,
        'kind', 'install',
        'orderNumber', i.order_number,
        'customerName', i.customer_name,
        'startOn', i.start_on
      ) order by i.start_on nulls last, i.order_number)
      from ops.installs i
      where i.archived_at is null
        and i.status <> 'cancelled'
        and ops.install_stage(i) = 'awaiting_access'
        and (v_rep is null or i.booking_rep_id = v_rep)
    ), '[]'::jsonb),
    'week', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', i.id,
        'kind', 'install',
        'orderNumber', i.order_number,
        'customerName', i.customer_name,
        'startOn', i.start_on
      ) order by i.start_on, i.order_number)
      from ops.installs i
      where i.archived_at is null
        and i.status not in ('cancelled', 'completed')
        and i.start_on between v_week_start and v_week_end
        and (v_rep is null or i.booking_rep_id = v_rep)
    ), '[]'::jsonb)
  );
end;
$$;

revoke all on function public.sales_pulse(uuid) from public, anon;
grant execute on function public.sales_pulse(uuid) to authenticated, service_role;
