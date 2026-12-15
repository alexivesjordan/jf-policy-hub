-- Read-only checks before the role and line manager migration.
-- Run on TEST jqdhkrlopmgbwbjebgxy. Do not run against production betcmpiriodyqvwgnoip.

select current_database() as database_name;

select pg_get_constraintdef(oid) as workspace_role_check
from pg_constraint
where conrelid = 'public.profiles'::regclass
  and conname = 'profiles_workspace_role_check';

select count(*) filter (where deleted_at is null and is_active and workspace_role = 'owner') as active_owners,
       count(*) filter (where deleted_at is null and workspace_role = 'manager') as managers,
       count(*) filter (where deleted_at is null) as live_profiles
from public.profiles;

select exists (
  select 1 from information_schema.columns
  where table_schema = 'public' and table_name = 'profiles' and column_name = 'manager_id'
) as profiles_manager_id,
exists (
  select 1 from information_schema.columns
  where table_schema = 'hr' and table_name = 'employees' and column_name = 'manager_id'
) as hr_employee_manager_id;

select p.proname,
       has_function_privilege('authenticated', p.oid, 'execute') as authenticated,
       has_function_privilege('anon', p.oid, 'execute') as anon
from pg_proc p
join pg_namespace n on n.oid = p.pronamespace
where n.nspname = 'public'
  and p.proname = 'admin_delete_user';
