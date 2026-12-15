-- Read-only checks before applying 20261215170000_sales_quote_delete.sql.
-- Does not write.

select quote_kind, count(*)
from ops.install_quotes
group by quote_kind
order by quote_kind;

select count(*) as standalone_service
from ops.service_quotes s
where not exists (
  select 1 from ops.install_quotes q
  where q.payload->>'serviceQuoteId' = s.id::text
);

select count(*) as missing_payload_kind
from ops.install_quotes
where payload->>'quoteKind' is distinct from quote_kind;

select status, count(*)
from ops.installs
group by status
order by status;

select to_regprocedure('public.workspace_can(text,text)') is not null as grant_helper,
       to_regclass('core.audit_log') is not null as audit_log;
