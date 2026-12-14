-- Rolls back 20261214081441_tenders.sql.
-- Deletes tender rows and bid library rows. Does not delete Policy Hub policies or subcontractor records.
-- storage.protect_delete rejects direct deletes from storage.objects and storage.buckets.
-- After this script, remove any bid-library objects and the bid-library bucket with the Storage API.
-- Do not run on production.

drop policy if exists bid_library_objects_read on storage.objects;
drop policy if exists bid_library_objects_insert on storage.objects;
drop policy if exists bid_library_objects_update on storage.objects;
drop policy if exists bid_library_objects_delete on storage.objects;

drop table if exists public.tender_library_links;
drop table if exists public.tender_reminders;
drop table if exists public.bid_library_items;
drop table if exists public.tenders;

drop function if exists public.bid_library_guard();
drop function if exists public.tender_guard();

alter table public.notifications drop constraint if exists notifications_kind_check;
alter table public.notifications
  add constraint notifications_kind_check
  check (kind in ('proposal', 'auto_applied', 'decision', 'hr', 'radar'));
