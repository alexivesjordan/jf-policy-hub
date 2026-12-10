-- Read only. Run before 20261210090745_service_visit_vehicles.sql. Not for production.

do $$
begin
  if to_regclass('svc.visit_vans') is not null then
    raise exception 'PRECHECK FAILED: svc.visit_vans already exists.';
  end if;
  if to_regclass('ops.vans') is null or to_regclass('svc.visits') is null then
    raise exception 'PRECHECK FAILED: fleet vans or service visits are missing.';
  end if;
  if to_regprocedure('public.ops_schedule(date,date)') is null then
    raise exception 'PRECHECK FAILED: public.ops_schedule is missing.';
  end if;
  if to_regprocedure('public.service_board(date,date)') is null then
    raise exception 'PRECHECK FAILED: public.service_board is missing.';
  end if;
  if to_regprocedure('public.service_visit_save(uuid,jsonb)') is null then
    raise exception 'PRECHECK FAILED: public.service_visit_save is missing.';
  end if;
  if to_regprocedure('svc.visit_json(uuid)') is null then
    raise exception 'PRECHECK FAILED: svc.visit_json is missing.';
  end if;
end
$$;
