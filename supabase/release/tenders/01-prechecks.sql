-- Run on TEST before 20261214081441_tenders.sql. Read-only. Raises if the names are already taken.

do $$
begin
  if to_regclass('public.tenders') is not null then
    raise exception 'public.tenders already exists';
  end if;
  if to_regclass('public.tender_reminders') is not null then
    raise exception 'public.tender_reminders already exists';
  end if;
  if to_regclass('public.bid_library_items') is not null then
    raise exception 'public.bid_library_items already exists';
  end if;
  if to_regclass('public.tender_library_links') is not null then
    raise exception 'public.tender_library_links already exists';
  end if;
  if to_regprocedure('public.tender_guard()') is not null then
    raise exception 'public.tender_guard already exists';
  end if;
  if to_regprocedure('public.bid_library_guard()') is not null then
    raise exception 'public.bid_library_guard already exists';
  end if;
  if exists (select 1 from storage.buckets where id = 'bid-library') then
    raise exception 'storage bucket bid-library already exists';
  end if;
  if to_regclass('public.radar_opportunities') is null then
    raise exception 'public.radar_opportunities is missing';
  end if;
  if to_regclass('public.policies') is null then
    raise exception 'public.policies is missing';
  end if;
  if to_regclass('ops.subcontractors') is null then
    raise exception 'ops.subcontractors is missing';
  end if;
  if to_regprocedure('public.workspace_can(text,text)') is null then
    raise exception 'public.workspace_can is missing';
  end if;
  if not exists (
    select 1
    from pg_constraint
    where conname = 'notifications_kind_check'
      and pg_get_constraintdef(oid) like '%radar%'
      and pg_get_constraintdef(oid) not like '%tender%'
  ) then
    raise exception 'notifications_kind_check is not the expected pre-tender check';
  end if;
end $$;
