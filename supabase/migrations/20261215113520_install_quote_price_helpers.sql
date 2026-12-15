-- Restore the three helpers public.install_book already calls.
-- #106 created them in 20261204221000_install_book_idempotent_price.sql.
-- #108 deleted that file when it reverted #106, so production never created
-- them. TEST still has them because it applied #106. #132 and #133 kept the
-- call. Postgres looks the function up when it plans the statement, so every
-- booking fails with "function ops.install_quote_price_matches(jsonb, jsonb)
-- does not exist", including when p_expected is null.
--
-- Bodies match pg_get_functiondef on TEST (jqdhkrlopmgbwbjebgxy) and the #106
-- migration. This file does not replace install_book.
--
-- install_book is security definer, owned by postgres, which is not a
-- superuser. These helpers stay security invoker. postgres keeps execute as
-- owner, which is the role install_book runs as, so a signed-in sales user
-- booking through install_book does not need a grant on the helpers.
-- Execute is revoked from public, anon, and authenticated.
-- search_path is pg_catalog on each function. The bodies call ops.* by schema
-- and otherwise use only built-ins.
--
-- create or replace, so this is safe where the functions already exist.
-- Callees are created first so a database without them can apply this in one pass.

create or replace function ops.install_money_same(p_left text, p_right text)
returns boolean
language sql
stable
set search_path = pg_catalog
as $$
  select nullif(btrim(coalesce(p_left, '')), '')::numeric
      is not distinct from nullif(btrim(coalesce(p_right, '')), '')::numeric;
$$;

create or replace function ops.install_lines_match(p_left jsonb, p_right jsonb)
returns boolean
language sql
stable
set search_path = pg_catalog
as $$
  with norm as (
    select side, coalesce(jsonb_agg(
      jsonb_build_object(
        'sku', coalesce(line->>'sku', ''),
        'qty', round(coalesce(nullif(line->>'qty', '')::numeric, 0), 4),
        'net', case
          when nullif(line->>'lineNet', '') is null then null
          else round((line->>'lineNet')::numeric, 2)
        end
      )
      order by coalesce(line->>'sku', ''), coalesce(nullif(line->>'qty', '')::numeric, 0), coalesce(nullif(line->>'lineNet', '')::numeric, 0)
    ), '[]'::jsonb) as lines
    from (
      select 'left' as side, line
      from jsonb_array_elements(coalesce(p_left, '[]'::jsonb)) line
      union all
      select 'right', line
      from jsonb_array_elements(coalesce(p_right, '[]'::jsonb)) line
    ) rows
    group by side
  )
  select coalesce((select lines from norm where side = 'left'), '[]'::jsonb)
      = coalesce((select lines from norm where side = 'right'), '[]'::jsonb);
$$;

create or replace function ops.install_quote_price_matches(p_payload jsonb, p_expected jsonb)
returns boolean
language sql
stable
set search_path = pg_catalog
as $$
  select ops.install_money_same(p_payload->>'installPrice', p_expected->>'installPrice')
     and ops.install_money_same(p_payload->>'goodsNet', p_expected->>'goodsNet')
     and ops.install_money_same(p_payload->>'orderNet', p_expected->>'orderNet')
     and ops.install_lines_match(p_payload->'lines', p_expected->'lines');
$$;

revoke all on function ops.install_money_same(text, text) from public, anon, authenticated;
revoke all on function ops.install_lines_match(jsonb, jsonb) from public, anon, authenticated;
revoke all on function ops.install_quote_price_matches(jsonb, jsonb) from public, anon, authenticated;
