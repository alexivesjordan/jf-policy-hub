# Install lift, length, and booking dates

Applied on TEST `jqdhkrlopmgbwbjebgxy` as `20261214172214` / `install_lift_length_dates`. Do not apply this to production from an agent.

## Pre-checks

- Confirm the target database is TEST, not `betcmpiriodyqvwgnoip`.
- `ops.pricing_settings` has no `local_max_miles` column yet.
- `public.install_book` is the four-argument function (`p_expected jsonb default null`).

## Release notes

- A floor above ground now requires "Lift suitable for equipment?". Yes removes the per-floor uplift. Steps still charge. Older quotes without the answer stay on the form and cannot be saved until it is answered.
- Install length is the pricer's on-site days, plus placeholder access hours from pricing settings. The quote and Book install both show it, and booking holds the crew for that many working days.
- A non-local multi-day install must fit in one Monday–Friday. A local site (one-way miles at or under the settings value, placeholder 30) may stop on Friday and resume Monday. Weekends are never worked. The same rule is enforced in `install_book`, `install_available_starts`, and `install_move`.
- SO-01527 maintenance prices are the existing rate card for six classified machines. Flooring stays at a zero warranty rate. Sled track (`JF-TT-SST`) is now `sled_track` with zero PM units and zero warranty rate. A line that is still `unknown_product` is listed and the maintenance price is withheld.

## Placeholder settings (not new money rates)

| Setting | Seed |
| --- | --- |
| Install hours per day | 8 |
| Hours per floor without a lift | 0.5 |
| Hours per step | 0.05 |
| Long carry hours | 1 |
| Local install miles | 30 |

## Tests

- Vitest: access answers, access price (45th floor drops £1,800), install length, start-date rules.
- `tsx --test`: service classification, SO-01527 prices (£495 / £895 / £995 / £1,295 / £1,695) and a withheld price when a line has no category. Twelve machines price above six.
- `supabase/tests/install_lift_dates.sql` on TEST: `RESULTS ok=4 fail=0` (the script then raises, so the session rolls back).
- Rollback `supabase/rollbacks/20261214172214_install_lift_length_dates_down.sql` was run inside a transaction on TEST. The new column and date function were gone inside that transaction. After `rollback`, the column, the Friday block, and the lift requirement were still in place.

## Rollback

Run the down script on TEST only. It drops the five settings columns and restores the previous pricing and booking functions. Quote rows and bookings stay. The lift answer inside `access_answers` is left in the JSON and is ignored by the restored ready-check.
