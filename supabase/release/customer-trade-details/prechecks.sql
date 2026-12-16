-- Read-only. Run before 20261216110000_customer_trade_details.sql.
-- Expected on a database that already has Logistics:
--   customer_trade_details is null
--   touch is null
--   can_use is not null
--   workspace_can is not null
-- Do not apply to production.

select
  to_regclass('logistics.customer_trade_details') as customer_trade_details,
  to_regprocedure('logistics.customer_trade_details_touch()') as touch,
  to_regprocedure('logistics.can_use()') as can_use,
  to_regprocedure('public.workspace_can(text, text)') as workspace_can;
