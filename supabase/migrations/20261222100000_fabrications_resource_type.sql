-- Add the fabricator resource type used by Jordan Metalwork.
-- New enum values cannot be used until this transaction commits.
-- Rollback: supabase/rollbacks/20261222100000_fabrications_resource_type_down.sql
-- Postgres cannot drop an enum value. The down file leaves fabricator in place
-- after no remaining rows use it.
-- New file only. Apply on TEST jqdhkrlopmgbwbjebgxy. Do not apply to production.

alter type ops.resource_type add value if not exists 'fabricator';
