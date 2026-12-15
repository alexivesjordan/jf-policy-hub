# Install quote price helpers

Applied on TEST `jqdhkrlopmgbwbjebgxy` as `20261215113520` / `install_quote_price_helpers`. Do not apply this to production `betcmpiriodyqvwgnoip`.

`public.install_book` calls `ops.install_quote_price_matches`. Postgres resolves that call when it plans the statement, so booking fails when the helper is missing, including when `p_expected` is null. #106 added the helper and `ops.install_money_same` and `ops.install_lines_match`. #108 deleted that migration. TEST still has the functions because it applied #106. Production never created them. #132 and #133 kept the call and did not recreate the helpers.

## Pre-checks

`supabase/release/install-quote-price-helpers/01-prechecks.sql` is read only. It requires the four-argument `install_book` and a call to `ops.install_quote_price_matches`. The helpers may already exist.

On TEST, before this migration: the pre-check passed. `price_matches`, `money_same`, and `lines_match` were already true.

## Release notes

- New migration only. Historical migrations are unchanged. `install_book` is not replaced.
- The three function bodies match `pg_get_functiondef` on TEST and the bodies in #106's `20261204221000_install_book_idempotent_price.sql`.
- Each function is `security invoker` and sets `search_path = pg_catalog`. The bodies call `ops.*` by schema and otherwise use built-ins. TEST's copies had no `search_path`; that setting is the only change to the definitions.
- `create or replace`, so applying this where the functions already exist keeps them.
- Execute is revoked from `public`, `anon`, and `authenticated`. `install_book` is `security definer`, owned by `postgres`. `postgres` is not a superuser and keeps execute as owner, which is the role the booking function runs as. A signed-in sales user does not need a grant on the helpers.

## Tests

- `npx tsc --noEmit` passed. Next.js stayed at 16.4.3.
- Vitest `src/lib/installs/quote-price-helpers.vitest.ts`: 1 file, 1 test passed. It checks the migration creates the three functions, sets `search_path`, revokes the three roles, and does not rewrite `install_book`.
- `supabase/tests/install_quote_price_helpers.sql` on TEST after the migration: `RESULTS ok=4 fail=0` (the script then raises, so the session rolls back). The functions exist, `search_path` is `pg_catalog`, `public` / `anon` / `authenticated` cannot execute them, and `10` matches `10.00`.
- On TEST, inside one transaction, the three functions were dropped. `install_book` then failed with `function ops.install_quote_price_matches(jsonb, jsonb) does not exist`. The migration SQL recreated them. A signed-in member with sales edit, and no operations edit, booked their own 1-day quote with `p_expected` null. The call returned that install with status `form_sent` and start `2026-12-15`. `authenticated` calling the helper directly was denied. A `security definer` function owned by `postgres`, called as `authenticated`, could run the helper. The rollback drops then made `install_book` fail with the missing-function error again. That transaction was rolled back.
- After the migration was applied for real, the same sales user booked again with `p_expected` null: `BOOK_OK start=2026-12-15 status=form_sent`. The transaction was aborted. The install is still `cancelled` on `2026-11-16`. Install count stayed 9.
- A second rolled-back call created a new install from an unlinked 1-day quote. The signed-in user who owns that quote has sales edit. `INSERT_BOOK_OK start=2026-12-15 status=form_sent`. The quote was unlinked again afterwards, and the install count stayed 9.
- The sales member's quote already has an install, and `ops.installs.quote_id` is unique, so that call updates the existing row. The unlinked quote is the insert path. Both were rolled back.

## Rollback

`supabase/rollbacks/20261215113520_install_quote_price_helpers_down.sql` drops the three functions and removes version `20261215113520` from `supabase_migrations.schema_migrations`.

Rolling this back breaks booking again. `install_book` still calls the helper, and Postgres resolves the call at plan time even when `p_expected` is null. Do not leave the rollback applied.

The drop was exercised inside the scratch transaction above. After that transaction rolled back, and after the real booking tests aborted, the forward functions were still in place.

## Verdict

READY. On `c762ce2`, CI / verify, the Vercel deployment, and Vercel Preview Comments passed. The branch has no merge conflict with main. Production was not used. Do not merge until review. Rolling back the helpers breaks booking again.
