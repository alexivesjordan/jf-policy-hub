-- Read only. Run before 20261210120000_ops_schedule_calendar.sql. Not for production.

do $$
begin
  if to_regprocedure('public.ops_schedule(date,date)') is null then
    raise exception 'PRECHECK FAILED: public.ops_schedule is missing.';
  end if;
  if to_regclass('svc.visits') is null or to_regclass('svc.visit_assignees') is null then
    raise exception 'PRECHECK FAILED: service visits are missing.';
  end if;
  if to_regclass('svc.visit_vans') is null then
    raise exception 'PRECHECK FAILED: service vans are missing. Apply 20261210090745_service_visit_vehicles.sql first.';
  end if;
  if (
    select count(*)
    from pg_attribute
    where attrelid = 'svc.visits'::regclass
      and attname in ('window_start', 'window_end', 'duration_minutes')
      and not attisdropped
  ) <> 3 then
    raise exception 'PRECHECK FAILED: visit clock columns are missing.';
  end if;
  if to_regclass('ops.resources') is null or to_regclass('ops.vans') is null then
    raise exception 'PRECHECK FAILED: resources or vans are missing.';
  end if;
end
$$;
