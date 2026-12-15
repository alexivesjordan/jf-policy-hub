-- Read-only checks before pulse person grants.
-- Run on TEST jqdhkrlopmgbwbjebgxy. Do not run against production betcmpiriodyqvwgnoip.

select current_database() as database_name;

select count(*) as profiles,
       count(*) filter (where workspace_role = 'owner' and deleted_at is null and is_active) as active_owners,
       count(*) filter (where deleted_at is null) as live_profiles
from public.profiles;

select lower(regexp_replace(btrim(coalesce(nullif(full_name, ''), btrim(coalesce(first_name, '') || ' ' || coalesce(last_name, '')))), '[[:space:]]+', ' ', 'g')) as person,
       workspace_role,
       public.workspace_level(id, 'people') as people,
       public.workspace_level(id, 'operations') as operations,
       public.workspace_level(id, 'sales') as sales,
       public.workspace_level(id, 'logistics') as logistics
from public.profiles
where deleted_at is null
order by person;

select name, resource_type, status, profile_id is not null as linked
from ops.resources
where resource_type in ('installer', 'helper')
order by name;
