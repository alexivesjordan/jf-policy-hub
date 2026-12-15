# Delete a quote, and show its type

Migration `20261215170000_sales_quote_delete.sql`.

A Sales user with edit can delete a quote that has not been booked. Delete sits next to Book install and asks once. The list shows Quote type: Install, PPM & Warranty, or Install, PPM & Warranty. Create is the brand red (`#ce0037`).

Quote type is `ops.install_quotes.quote_kind`, the value stored when the quote is created. Install is `install`. PPM & Warranty is a `ops.service_quotes` row. Install, PPM & Warranty is `combined`, which is also how a quote with a linked service quote was already classified. The migration copies `quote_kind` onto `payload.quoteKind` where that key was missing.

## Apply

1. Run `prechecks.sql`. It only reads.
2. Apply `supabase/migrations/20261215170000_sales_quote_delete.sql` on TEST `jqdhkrlopmgbwbjebgxy`.

## Rollback

`supabase/rollbacks/20261215170000_sales_quote_delete_down.sql`.

The rollback drops `sales_quote_delete` and restores the previous quote read. Quote rows stay. A `quoteKind` key copied onto the payload stays. Do not run it on production from this branch.

## TEST

Prechecks on `jqdhkrlopmgbwbjebgxy`: 7 `install` quotes, 3 `combined` quotes, 13 standalone service quotes, 10 payloads missing `quoteKind`, 8 cancelled installs, 1 completed install, `workspace_can` present, `core.audit_log` present.

After apply: the 10 payloads have `quoteKind`. Quote counts are unchanged (10 install quotes, 16 service quotes).

`supabase/tests/sales_quote_delete.sql` on TEST: `RESULTS ok=8 fail=0`. The script then raises, so the session rolls back. A sales viewer is refused. A `form_sent` install is refused with "That quote is already booked." and its reservation stays. An open quote is removed and one `core.audit_log` delete row is written. A `requested` install is refused with "That quote is already scheduled as an install." and its reservation stays. A standalone PPM quote is removed and audited.

The rollback was run on TEST inside a transaction. Inside it, `sales_quote_delete` was gone and `sales_quote_read` no longer returned `canDelete`. After the transaction rolled back, both were back and the 10 install quotes and 16 service quotes were still there. No `DEL-` test rows remain.

`public.sales_quote_delete` is `SECURITY DEFINER` with `search_path = pg_catalog, ops, core, public`. `PUBLIC` and `anon` cannot execute it. `authenticated` can, and the body requires `workspace_can('sales', 'edit')`. The security advisor warns about that, the same warning it already raises for `sales_quote_board` and `sales_quote_read`. The grant is intentional.

## Verdict

READY for review. Not applied to production.

Destructive steps:

- Confirming Delete hard-deletes the quote. Quotes have no `deleted_at`. The existing expired-quote purge already hard-deletes quote-only rows, and this follows that. `core.audit_log` keeps the order number, type, and customer name.
- A combined quote also deletes its PPM row when no install and no other quote still point at it.
- A quote that is already booked (`form_sent` and the other live booked statuses) or scheduled (`requested` or `scheduled`) is refused. Those reservations stay.
- A cancelled or completed install is also refused ("That quote is already an install.") so job history is not removed.
- The rollback does not put a deleted quote back. Do not run the delete function against a quote you need to keep.
- The payload `quoteKind` backfill is left in place by the rollback. It only fills a missing key from the column that was already there.
