-- Logistics opens from the Logistics grant.
-- A field engineer is not turned away when that grant is view or edit.
-- Operations view no longer opens Logistics on its own.
-- New file only. Apply on TEST jqdhkrlopmgbwbjebgxy. Do not apply to production.

create or replace function logistics.can_use()
returns boolean
language sql
stable
security invoker
set search_path = public
as $$
  select public.workspace_can('logistics', 'view');
$$;

comment on function logistics.can_use() is
  'True when the signed-in person has Logistics view or edit. Crew class does not grant or remove it.';

revoke all on function logistics.can_use() from public, anon;
grant execute on function logistics.can_use() to authenticated, service_role;
