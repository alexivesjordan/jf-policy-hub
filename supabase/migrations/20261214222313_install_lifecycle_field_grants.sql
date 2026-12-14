create or replace function public.install_booking_clashes(p_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ops, svc, public
as $$
declare
  v_row ops.installs%rowtype;
  v_ids uuid[];
  v_days date[];
  v_hits text[];
begin
  if ops.is_field_engineer() and not public.workspace_is_admin() then
    raise exception 'app: You cannot see that install.';
  end if;
  if not (public.workspace_can('operations', 'view') or public.workspace_is_admin()) then
    raise exception 'app: You cannot see that install.';
  end if;
  select * into v_row from ops.installs where id = p_id;
  if v_row.id is null or v_row.start_on is null or v_row.end_on is null then
    return '[]'::jsonb;
  end if;
  v_ids := ops.install_resource_ids(v_row.resources);
  select coalesce(array_agg(day order by day), '{}') into v_days
  from generate_series(v_row.start_on, v_row.end_on, interval '1 day') listed(day)
  where extract(isodow from listed.day::date) < 6;
  select coalesce(array_agg(distinct hit order by hit), '{}') into v_hits
  from (
    select r.name || ' is on install ' || other.order_number as hit
    from ops.install_reservations ir
    join ops.installs other on other.id = ir.install_id
    join ops.resources r on r.id = ir.resource_id
    where ir.resource_id = any (v_ids)
      and ir.day = any (v_days)
      and other.id <> v_row.id
      and other.archived_at is null
      and other.status not in ('cancelled', 'requested', 'quoting')
    union all
    select r.name || ' has a service visit at ' || s.customer_name
    from svc.visit_assignees a
    join svc.visits v on v.id = a.visit_id
    join svc.sites s on s.id = v.site_id
    join ops.resources r on r.id = a.resource_id
    where to_regclass('svc.visits') is not null
      and a.resource_id = any (v_ids)
      and v.visit_on = any (v_days)
    union all
    select r.name || ' is away'
    from ops.unavailability u
    join ops.resources r on r.id = u.resource_id
    where u.resource_id = any (v_ids)
      and u.ends_on >= v_row.start_on
      and u.starts_on <= v_row.end_on
  ) listed;
  return to_jsonb(coalesce(v_hits, '{}'::text[]));
end;
$$;

create or replace function public.install_resource_choices()
returns jsonb
language plpgsql
stable
security definer
set search_path = ops, public
as $$
begin
  if ops.is_field_engineer() and not public.workspace_is_admin() then
    raise exception 'app: You cannot see install resources.';
  end if;
  if not (public.workspace_can('operations', 'view') or public.workspace_is_admin()) then
    raise exception 'app: You cannot see install resources.';
  end if;
  return jsonb_build_object(
    'installers', coalesce((
      select jsonb_agg(jsonb_build_object('id', r.id, 'name', r.name) order by r.name)
      from ops.resources r
      where r.status = 'active' and r.resource_type in ('installer', 'helper', 'driver')
    ), '[]'::jsonb),
    'vans', coalesce((
      select jsonb_agg(jsonb_build_object('id', r.id, 'name', r.name) order by r.name)
      from ops.resources r
      where r.status = 'active' and r.resource_type = 'van'
    ), '[]'::jsonb)
  );
end;
$$;

create or replace function public.install_work_board(p_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ops, public
as $$
begin
  if auth.uid() is null then
    raise exception 'app: You need to be signed in.';
  end if;
  if ops.is_field_engineer() and not public.workspace_is_admin()
     and not exists (
       select 1
       from ops.install_work_tasks t
       join ops.install_work_assignees a on a.task_id = t.id
       where t.install_id = p_id and a.profile_id = auth.uid()
     ) then
    raise exception 'app: You cannot see that install.';
  end if;
  if not exists (select 1 from ops.installs where id = p_id) then
    raise exception 'app: That install was not found.';
  end if;
  if not (
    public.workspace_can('operations', 'view')
    or public.workspace_can('sales', 'view')
    or public.workspace_is_admin()
    or exists (
      select 1
      from ops.install_work_tasks t
      join ops.install_work_assignees a on a.task_id = t.id
      where t.install_id = p_id and a.profile_id = auth.uid()
    )
  ) then
    raise exception 'app: You cannot see that install.';
  end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object(
      'id', t.id,
      'kind', t.kind,
      'title', t.title,
      'status', t.status,
      'dueAt', t.due_at,
      'completedAt', t.completed_at,
      'wasLate', t.was_late,
      'orderNeeded', t.order_needed,
      'items', t.items,
      'assignees', coalesce((
        select jsonb_agg(jsonb_build_object('id', p.id, 'name', p.full_name) order by p.full_name)
        from ops.install_work_assignees a
        join public.profiles p on p.id = a.profile_id
        where a.task_id = t.id
      ), '[]'::jsonb)
    ) order by t.due_at, t.title)
    from ops.install_work_tasks t
    where t.install_id = p_id and t.status <> 'cancelled'
  ), '[]'::jsonb);
end;
$$;

create or replace function public.install_work_save(p_task uuid, p_done boolean, p_items jsonb, p_order_needed boolean)
returns jsonb
language plpgsql
security definer
set search_path = ops, public
as $$
declare
  v_task ops.install_work_tasks%rowtype;
  v_items jsonb;
begin
  if auth.uid() is null then
    raise exception 'app: You need to be signed in.';
  end if;
  if ops.is_field_engineer() and not public.workspace_is_admin()
     and not exists (
       select 1 from ops.install_work_assignees a
       where a.task_id = p_task and a.profile_id = auth.uid()
     ) then
    raise exception 'app: You cannot change that task.';
  end if;
  select * into v_task from ops.install_work_tasks where id = p_task for update;
  if v_task.id is null or v_task.status = 'cancelled' then
    raise exception 'app: That task was not found.';
  end if;
  if not (
    public.workspace_can('operations', 'edit')
    or public.workspace_is_admin()
    or exists (select 1 from ops.install_work_assignees a where a.task_id = v_task.id and a.profile_id = auth.uid())
  ) then
    raise exception 'app: You cannot change that task.';
  end if;
  select coalesce(jsonb_agg(
    jsonb_build_object(
      'key', item->>'key',
      'label', item->>'label',
      'done', coalesce((
        select incoming->>'done' = 'true'
        from jsonb_array_elements(coalesce(p_items, '[]'::jsonb)) incoming
        where incoming->>'key' = item->>'key'
        limit 1
      ), false)
    )
  ), '[]'::jsonb)
  into v_items
  from jsonb_array_elements(coalesce(v_task.items, '[]'::jsonb)) item;
  update ops.install_work_tasks set
    items = case when jsonb_array_length(v_items) = 0 then items else v_items end,
    order_needed = coalesce(p_order_needed, false),
    status = case when coalesce(p_done, false) then 'done' else status end,
    completed_at = case
      when coalesce(p_done, false) and status <> 'done' then now()
      else completed_at
    end,
    completed_by = case
      when coalesce(p_done, false) and status <> 'done' then auth.uid()
      else completed_by
    end,
    was_late = case
      when coalesce(p_done, false) and status <> 'done' then now() > due_at
      else was_late
    end,
    updated_at = now()
  where id = v_task.id;
  if coalesce(p_order_needed, false) and not v_task.order_needed then
    perform ops.notify_install_staff(v_task.install_id, 'Order needed', v_task.title);
  end if;
  if v_task.kind = 'qc' and coalesce(p_done, false) and v_task.status <> 'done' then
    update ops.installs
    set status = 'qc', updated_at = now()
    where id = v_task.install_id and status in ('form_sent', 'form_done');
  end if;
  return public.install_work_board(v_task.install_id);
end;
$$;
