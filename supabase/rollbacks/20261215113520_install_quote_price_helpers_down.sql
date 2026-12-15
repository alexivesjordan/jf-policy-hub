-- Rolls back 20261215113520_install_quote_price_helpers.
-- Drops the three price helpers. public.install_book still calls
-- ops.install_quote_price_matches. Postgres resolves that call when the
-- statement is planned, so booking fails again even when p_expected is null.
-- Do not leave this rollback applied.

drop function if exists ops.install_quote_price_matches(jsonb, jsonb);
drop function if exists ops.install_money_same(text, text);
drop function if exists ops.install_lines_match(jsonb, jsonb);

delete from supabase_migrations.schema_migrations
where version = '20261215113520';
