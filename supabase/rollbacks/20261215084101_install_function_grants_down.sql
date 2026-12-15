-- Rolls back 20261215084101_install_function_grants.
-- Run this before the lifecycle rollback, which drops the two trigger functions.
-- Restoring these grants puts anon and PUBLIC execute back on install_book.

grant execute on function public.install_book(uuid, date, text, jsonb) to public, anon;

grant execute on function ops.rewrite_legacy_install_status() to public;

grant execute on function ops.advance_install_on_access() to public;
