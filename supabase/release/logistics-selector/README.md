# Logistics selector

Migration `20261215191000_logistics_grant_route.sql`.

The pulse list and the Logistics page follow the Logistics grant. A field engineer with view or edit can open Logistics from every pulse. Someone with no Logistics grant cannot. An Operations grant does not open it.

## Apply

1. Run `01-prechecks.sql`. It only reads.
2. Apply `supabase/migrations/20261215191000_logistics_grant_route.sql` on TEST `jqdhkrlopmgbwbjebgxy`.

Do not apply this to production `betcmpiriodyqvwgnoip`.

## Rollback

`supabase/rollbacks/20261215191000_logistics_grant_route_down.sql` puts the previous `logistics.can_use()` back. No rows are deleted.

Try the rollback on TEST inside a transaction before using it anywhere else. After that transaction rolls back, the grant check is still in place.

## TEST evidence

Precheck on `jqdhkrlopmgbwbjebgxy`: `logistics.can_use()` refused field engineers and accepted Operations view. No office user had Operations without a Logistics grant. No field engineer had Logistics open.

`supabase/tests/logistics_grant_route.sql` reported `passed=5 failed=0` and rolled back. A field engineer with Logistics edit was allowed, a view user was allowed, an Operations edit with Logistics none was refused, and a field engineer with Logistics none was refused.

The rollback was run on TEST inside a transaction. Inside it, `logistics.can_use()` again refused field engineers and used Operations view. After the transaction rolled back, the Logistics grant check was still in place. No test rows remain from that script.
