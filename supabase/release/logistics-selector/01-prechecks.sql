-- Read-only. Run on TEST jqdhkrlopmgbwbjebgxy before 20261215191000.
-- Do not run against production betcmpiriodyqvwgnoip.

select current_database() as database_name;

select
  pg_get_functiondef('logistics.can_use()'::regprocedure) like '%is_field_engineer%' as refuses_field_engineer,
  pg_get_functiondef('logistics.can_use()'::regprocedure) like '%workspace_can(''operations''%' as uses_operations_grant,
  pg_get_functiondef('logistics.can_use()'::regprocedure) like '%workspace_can(''logistics''%' as uses_logistics_grant;

select
  count(*) filter (where g.module_id = 'logistics' and g.level in ('view', 'edit')) as logistics_open,
  count(*) filter (
    where g.module_id = 'logistics'
      and g.level in ('view', 'edit')
      and p.team_member_type in ('primary_field_engineer', 'secondary_field_engineer')
  ) as field_engineers_with_logistics
from public.pulse_grants g
join public.profiles p on p.id = g.profile_id
where p.deleted_at is null;
