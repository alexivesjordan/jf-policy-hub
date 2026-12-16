-- Rolls back 20261216110000_customer_trade_details.sql.
-- Drops logistics.customer_trade_details and every saved VAT and EORI row.
-- Does not change issued commercial invoices.
-- Do not apply to production.

drop trigger if exists customer_trade_details_touch on logistics.customer_trade_details;
drop function if exists logistics.customer_trade_details_touch();
drop table if exists logistics.customer_trade_details;
