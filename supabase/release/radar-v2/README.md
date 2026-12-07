# Opportunity Radar data model v2

Extends `radar_opportunities` and adds the side tables. Does not edit an earlier migration.

## What changed

- Research columns and sales columns on `radar_opportunities`. Archive is `archived_at`, not a new status. `dismissed` stays the stored status.
- Companies, contacts, contact routes, research, sources, score history, activity, outreach log and drafts, team, tasks, and saved views.
- `radar_opportunity_list` is a `security_invoker` view.
- `radar_bulk_update` updates at most 100 rows and skips pushed rows.
- Existing rows are copied 1:1 into a company, a score-history row, an import activity row, and a source row. Nothing is deleted.
- The guard blocks `authenticated` from editing research columns. Ingest still writes as `service_role` and does not include sales columns.

## Pre-checks

`supabase/release/radar-v2/01-prechecks.sql`. Read only.

## Rollback

`supabase/rollbacks/20261207120000_radar_v2_down.sql`.

It drops the new objects and restores `radar_guard_opportunity()` from `20261128600000`. It does not drop `pg_trgm`. It fails if any url is null or any source is outside the previous three.

Test it on TEST inside a transaction, then roll that transaction back so the forward migration stays applied.

## TEST

Applied to `jqdhkrlopmgbwbjebgxy` only. Four existing rows became four companies, four score-history rows, four import activity rows and four sources, with no null kind, headline, company or discovered date. `supabase/tests/radar_v2.sql` reported `ok=12 fail=0` and rolled back. The rollback script was run inside a transaction: companies were gone inside that transaction, and the four companies were still there afterwards.

`radar_log_activity` stays executable by `authenticated` on purpose. It checks sales edit. The after-trigger functions are not executable by `authenticated`.

## Destructive steps

None in the forward migration. The rollback drops the new tables and columns.
