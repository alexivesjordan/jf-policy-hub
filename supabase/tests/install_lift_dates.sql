-- Lift readiness and install start-date rules.
-- Raises RESULTS and rolls back. Run on TEST only.

do $$
declare
  v_ok integer := 0;
  v_fail integer := 0;
  v_notes text := '';
  v_lift_missing boolean;
  v_lift_yes boolean;
  v_fri text;
  v_local text;
  v_sat text;
  v_thu text;
  v_mon5 text;
  v_mon6 text;
begin
  v_lift_missing := ops.access_answers_ready('{"groundFloor":"no","floorLevel":"45","steps":"0","parking":"no","accessPoint":"double_door","otherMode":"none"}'::jsonb);
  v_lift_yes := ops.access_answers_ready('{"groundFloor":"yes","parking":"no","accessPoint":"double_door","otherMode":"none"}'::jsonb)
    and ops.access_answers_ready('{"groundFloor":"no","floorLevel":"45","steps":"0","equipmentLift":"yes","parking":"no","accessPoint":"double_door","otherMode":"none"}'::jsonb);
  if v_lift_missing = false and v_lift_yes then
    v_ok := v_ok + 1;
  else
    v_fail := v_fail + 1;
    v_notes := v_notes || ' lift;';
  end if;

  v_fri := ops.install_start_block(date '2026-12-18', 2, false);
  v_local := ops.install_start_block(date '2026-12-18', 2, true);
  v_sat := ops.install_start_block(date '2026-12-19', 1, true);
  v_thu := ops.install_start_block(date '2026-12-17', 3, false);
  v_mon5 := ops.install_start_block(date '2026-12-14', 5, false);
  v_mon6 := ops.install_start_block(date '2026-12-14', 6, false);
  if v_fri = 'Spans a weekend' and v_local is null and v_sat = 'Weekend' and v_thu = 'Spans a weekend' and v_mon5 is null and v_mon6 = 'Spans a weekend' then
    v_ok := v_ok + 1;
  else
    v_fail := v_fail + 1;
    v_notes := v_notes || ' dates ' || coalesce(v_fri, 'null') || ';';
  end if;

  if ops.install_quote_is_local('{"oneWayMiles":30}'::jsonb)
     and not ops.install_quote_is_local('{"oneWayMiles":31}'::jsonb)
     and not ops.install_quote_is_local('{}'::jsonb) then
    v_ok := v_ok + 1;
  else
    v_fail := v_fail + 1;
    v_notes := v_notes || ' local;';
  end if;

  if position('install_start_block' in pg_get_functiondef('public.install_book(uuid,date,text,jsonb)'::regprocedure)) > 0
     and position('install_start_block' in pg_get_functiondef('public.install_available_starts(uuid,date,date)'::regprocedure)) > 0
     and position('install_start_block' in pg_get_functiondef('public.install_move(uuid,date)'::regprocedure)) > 0 then
    v_ok := v_ok + 1;
  else
    v_fail := v_fail + 1;
    v_notes := v_notes || ' enforce;';
  end if;

  raise exception 'RESULTS ok=% fail=% %', v_ok, v_fail, v_notes;
end
$$;
