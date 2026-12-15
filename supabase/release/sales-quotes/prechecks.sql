-- Read-only checks before applying 20261215140000_sales_quote_board.sql.
-- Does not write.

select count(*) as install_quotes
from ops.install_quotes;

select count(*) as named
from ops.install_quotes
where nullif(btrim(payload->>'customerName'), '') is not null;

select count(*) as valued
from ops.install_quotes
where nullif(btrim(payload->>'goodsNet'), '') is not null;

select count(*) as service_quotes
from ops.service_quotes;

select to_regprocedure('public.install_book(uuid,date,text,jsonb)') is not null as install_book_ready;

select indexdef
from pg_indexes
where schemaname = 'ops'
  and tablename = 'install_reservations'
  and indexname = 'install_reservations_install_resource_day_uidx';
