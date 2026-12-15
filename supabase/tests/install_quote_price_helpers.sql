-- The three price helpers exist, are not executable by the API roles, and compare money the way booking expects.
-- Raises RESULTS and rolls back. Run on TEST only.

do $$
declare
  v_ok integer := 0;
  v_fail integer := 0;
  v_notes text := '';
  v_locked boolean;
  v_path boolean;
begin
  if to_regprocedure('ops.install_money_same(text,text)') is not null
     and to_regprocedure('ops.install_lines_match(jsonb,jsonb)') is not null
     and to_regprocedure('ops.install_quote_price_matches(jsonb,jsonb)') is not null then
    v_ok := v_ok + 1;
  else
    v_fail := v_fail + 1;
    v_notes := v_notes || ' missing;';
  end if;

  select bool_and(coalesce(p.proconfig, '{}') @> array['search_path=pg_catalog'])
    into v_path
  from pg_proc p
  join pg_namespace n on n.oid = p.pronamespace
  where n.nspname = 'ops'
    and p.proname in ('install_money_same', 'install_lines_match', 'install_quote_price_matches');
  if v_path then
    v_ok := v_ok + 1;
  else
    v_fail := v_fail + 1;
    v_notes := v_notes || ' search_path;';
  end if;

  select bool_and(
    not has_function_privilege('public', p.oid, 'execute')
    and not has_function_privilege('anon', p.oid, 'execute')
    and not has_function_privilege('authenticated', p.oid, 'execute')
  ) into v_locked
  from pg_proc p
  join pg_namespace n on n.oid = p.pronamespace
  where n.nspname = 'ops'
    and p.proname in ('install_money_same', 'install_lines_match', 'install_quote_price_matches');
  if v_locked then
    v_ok := v_ok + 1;
  else
    v_fail := v_fail + 1;
    v_notes := v_notes || ' grants;';
  end if;

  if ops.install_money_same('10', '10.00')
     and not ops.install_money_same('10', '11')
     and ops.install_quote_price_matches(
       '{"installPrice":"10","goodsNet":"1","orderNet":"2","lines":[{"sku":"A","qty":"1","lineNet":"3"}]}'::jsonb,
       '{"installPrice":"10.00","goodsNet":"1.00","orderNet":"2","lines":[{"sku":"A","qty":"1.0000","lineNet":"3.00"}]}'::jsonb
     )
     and not ops.install_quote_price_matches(
       '{"installPrice":"10","goodsNet":"1","orderNet":"2","lines":[]}'::jsonb,
       '{"installPrice":"11","goodsNet":"1","orderNet":"2","lines":[]}'::jsonb
     ) then
    v_ok := v_ok + 1;
  else
    v_fail := v_fail + 1;
    v_notes := v_notes || ' compare;';
  end if;

  raise exception 'RESULTS ok=% fail=% %', v_ok, v_fail, v_notes;
end
$$;
