# Radar runs and discovery defaults

`20261207180000_radar_runs.sql` adds `radar_runs` and, on the settings row, removes the `flooring` exclusion, adds CPV prefixes `374`, `51121000`, `452122` and `45212`, and adds the new fitness keywords when the keyword check still passes.

## Pre-checks

`01-prechecks.sql`. Read only. Expect `runs_absent`.

## Rollback

`supabase/rollbacks/20261207180000_radar_runs_down.sql` drops `radar_runs` only. It does not put `flooring` back. Test it on TEST inside a transaction, then roll that transaction back.
