# Sales quotes

Migration `20261215140000_sales_quote_board.sql`.

Sales Pulse quotes are one list. Every rep who can open Sales Pulse sees every quote, with filters for assignee, status, and create date. Creating a quote happens in a modal on that list. Booking still uses the calendar modal. A booked quote is the same row: its status becomes the install status, and the row opens the booked install.

The migration copies customer name, order value, install price, and order weight onto `ops.install_quotes` from the payload. Blank name, value, or weight can be filled later from a Cin7 read. Nothing is written to Cin7.

Short bookings insert resource holds without `ON CONFLICT`. A database that does not have the `(install_id, resource_id, day)` unique index was refusing every 1-day booking before a reason could be shown. The booking screen now shows the database reason when a booking is refused.

## Apply

1. Run `prechecks.sql`. It only reads.
2. Apply `supabase/migrations/20261215140000_sales_quote_board.sql`.

## Rollback

`supabase/rollbacks/20261215140000_sales_quote_board_down.sql`.

The rollback drops the list functions and the copied columns. Quote rows and payloads stay. A customer name, order value, or weight that existed only on the new columns is removed. `install_save_quote` and `hold_install_resources` go back to the previous versions, including `ON CONFLICT (install_id, resource_id, day)`.

Try the rollback on TEST inside a transaction before using it anywhere else.

## Verdict

READY for review. Not applied to production.

Prechecks on TEST `jqdhkrlopmgbwbjebgxy`: 10 install quotes, 8 with a customer name already in the payload, 10 with an order value, 16 service quotes, `install_book` present, and the reservation unique index present.

The migration is applied on TEST. The 10 quote rows are still there. 8 names, 10 order values, and 10 install prices were copied from the payload. None of those rows had a stored weight, and this environment has no Cin7 credentials, so order weight stays blank until a signed-in list load can read it from Cin7. That read does not write to Cin7.

A 1-day booking on TEST returned status `form_sent` for 21 Dec 2026 and was rolled back, so no test install remains. A Saturday start was refused with `app: That start date is not available.` The booking screen shows that text instead of a generic failure. Short bookings no longer use `ON CONFLICT`, which was refusing every 1-day job when the unique index was missing.

The rollback was run on TEST inside a transaction: the new columns and `sales_quote_board` disappeared, and `hold_install_resources` went back to `ON CONFLICT`. After the transaction rolled back, the columns, the board function, and the 10 quotes were still there.

The rollback drops the copied columns. A customer name, order value, or weight that exists only on those columns is removed. Quote rows and payloads stay. That is the destructive step. Do not run it on production from this branch.
