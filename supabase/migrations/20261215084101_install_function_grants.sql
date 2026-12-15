-- Close default execute grants left by the lift and lifecycle migrations.
-- #132 dropped public.install_book(uuid, date, text) and created the four-argument
-- function without revoking PUBLIC and anon. The lifecycle migration replaced
-- that function and kept the grant. authenticated and service_role keep execute.
--
-- The other functions created or replaced in #132 and the lifecycle migrations
-- already revoke PUBLIC and anon, except the two trigger functions below. Those
-- were created with the default PUBLIC execute grant. Anon has no usage on ops;
-- authenticated does, so the revoke closes that call as well. Triggers still run
-- as the table owner.

revoke execute on function public.install_book(uuid, date, text, jsonb) from public, anon;

grant execute on function public.install_book(uuid, date, text, jsonb) to authenticated, service_role;

revoke all on function ops.rewrite_legacy_install_status() from public, anon, authenticated;

revoke all on function ops.advance_install_on_access() from public, anon, authenticated;
