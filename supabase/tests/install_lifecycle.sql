-- Install lifecycle rules. Raises RESULTS and rolls back. Run on TEST only.

do $$
declare
  v_ok integer := 0;
  v_fail integer := 0;
  v_notes text := '';
  v_lewis uuid;
  v_christian uuid;
  v_hotel timestamptz;
  v_soon timestamptz;
  v_qc timestamptz;
  v_book text;
begin
  v_lewis := ops.named_installer('lewis');
  v_christian := ops.named_installer('christian');
  if v_lewis is not null and v_christian is not null and v_lewis is distinct from v_christian then
    v_ok := v_ok + 1;
  else
    v_fail := v_fail + 1;
    v_notes := v_notes || ' crew;';
  end if;

  if ops.install_start_block(date '2026-12-18', 4, false) is null
     and ops.install_start_block(date '2026-12-18', 3, false) = 'Spans a weekend'
     and ops.install_start_block(date '2026-12-14', 6, false) is null
     and ops.install_start_block(date '2026-12-19', 1, true) = 'Weekend' then
    v_ok := v_ok + 1;
  else
    v_fail := v_fail + 1;
    v_notes := v_notes || ' dates;';
  end if;

  v_hotel := ops.work_due(date '2026-12-21', 'hotel', timestamptz '2026-12-01 09:00+00');
  v_soon := ops.work_due(date '2026-12-03', 'hotel', timestamptz '2026-12-01 09:00+00');
  v_qc := ops.work_due(date '2026-12-21', 'qc', timestamptz '2026-12-01 09:00+00');
  if v_hotel = timestamptz '2026-12-14 08:00+00'
     and v_soon = timestamptz '2026-12-01 09:00+00'
     and v_qc = timestamptz '2026-12-20 08:00+00'
     and ops.work_due(date '2026-12-21', 'kit', timestamptz '2026-12-01 09:00+00') = timestamptz '2026-12-19 08:00+00' then
    v_ok := v_ok + 1;
  else
    v_fail := v_fail + 1;
    v_notes := v_notes || ' due;';
  end if;

  v_book := pg_get_functiondef('public.install_book(uuid,date,text,jsonb)'::regprocedure);
  if position('requested' in v_book) > 0
     and position('form_sent' in v_book) > 0
     and position('v_total >= 4' in v_book) > 0
     and position('other.status not in (''cancelled'', ''completed'')' in v_book) > 0
     and position('install_start_block' in pg_get_functiondef('public.install_available_starts(uuid,date,date)'::regprocedure)) > 0
     and position('install_start_block' in pg_get_functiondef('public.install_move(uuid,date)'::regprocedure)) > 0
     and position('sync_install_work' in pg_get_functiondef('public.install_move(uuid,date)'::regprocedure)) > 0 then
    v_ok := v_ok + 1;
  else
    v_fail := v_fail + 1;
    v_notes := v_notes || ' enforce;';
  end if;

  if exists (
    select 1 from pg_constraint
    where conrelid = 'ops.installs'::regclass
      and pg_get_constraintdef(oid) like '%requested%'
      and pg_get_constraintdef(oid) not like '%''booked''%'
  ) and not exists (
    select 1 from ops.install_reservations
    group by resource_id, day
    having count(*) > 1
  ) then
    v_ok := v_ok + 1;
  else
    v_fail := v_fail + 1;
    v_notes := v_notes || ' schema;';
  end if;

  raise exception 'RESULTS ok=% fail=% %', v_ok, v_fail, v_notes;
end
$$;
