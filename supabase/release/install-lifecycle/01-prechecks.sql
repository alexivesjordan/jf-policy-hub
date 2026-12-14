-- Read only. Run before 20261214221006_install_lifecycle.sql. Not for production.
-- Target is TEST jqdhkrlopmgbwbjebgxy. Never run this against betcmpiriodyqvwgnoip.

do $$
begin
  if to_regclass('ops.installs') is null then
    raise exception 'PRECHECK FAILED: ops.installs is missing.';
  end if;
  if to_regprocedure('public.install_book(uuid,date,text,jsonb)') is null then
    raise exception 'PRECHECK FAILED: public.install_book is missing.';
  end if;
  if to_regclass('ops.install_work_tasks') is not null then
    raise exception 'PRECHECK FAILED: ops.install_work_tasks already exists.';
  end if;
  if not exists (
    select 1 from pg_constraint
    where conrelid = 'ops.installs'::regclass
      and conname = 'installs_status_check'
      and pg_get_constraintdef(oid) like '%booked%'
  ) then
    raise exception 'PRECHECK FAILED: install status check is not the previous list.';
  end if;
end
$$;
