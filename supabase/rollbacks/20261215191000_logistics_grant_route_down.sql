-- Restores logistics.can_use() from before 20261215191000.
-- A field engineer is refused again, and Operations view opens Logistics.
-- No rows are deleted.
-- Do not apply to production. Test inside a transaction on TEST first.

create or replace function logistics.can_use()
returns boolean
language sql
stable
security definer
set search_path = logistics, ops, public
as $$
  select auth.uid() is not null
    and not ops.is_field_engineer()
    and (
      public.workspace_is_admin()
      or public.workspace_can('operations', 'view')
    );
$$;

comment on function logistics.can_use() is null;

revoke all on function logistics.can_use() from public, anon;
grant execute on function logistics.can_use() to authenticated, service_role;
