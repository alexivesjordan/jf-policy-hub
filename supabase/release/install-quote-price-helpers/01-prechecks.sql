-- Read only. Run on the database that will receive the migration.
-- Do not run this against production betcmpiriodyqvwgnoip from an agent.
--
-- install_book must already be the four-argument function that calls the helper.
-- The helpers may already exist. TEST applied #106. Production never did.
-- The forward migration is safe in both cases.

do $$
begin
  if to_regprocedure('public.install_book(uuid,date,text,jsonb)') is null then
    raise exception 'PRECHECK FAILED: public.install_book(uuid, date, text, jsonb) is missing.';
  end if;
  if position(
    'ops.install_quote_price_matches'
    in pg_get_functiondef('public.install_book(uuid,date,text,jsonb)'::regprocedure)
  ) = 0 then
    raise exception 'PRECHECK FAILED: install_book does not call ops.install_quote_price_matches.';
  end if;
end
$$;

select
  to_regprocedure('ops.install_quote_price_matches(jsonb,jsonb)') is not null as price_matches,
  to_regprocedure('ops.install_money_same(text,text)') is not null as money_same,
  to_regprocedure('ops.install_lines_match(jsonb,jsonb)') is not null as lines_match;
