# Service visit vehicles

Migration `20261210090745_service_visit_vehicles.sql`.

A service visit can occupy one or more rows from `ops.vans` (the same fleet the schedule already lists, such as BV70 ZTG). The link is `svc.visit_vans`. The day and the window stay on `svc.visits`, so changing the time moves the van on the schedule and the board.

Installs are unchanged. They still occupy a van for the whole job when the job sheet registration matches `ops.vans`, and when a van-type resource with that registration is reserved. The schedule reads those bookings and the new service events from the same `public.ops_schedule` payload (`rowKind` `van`).

A clash warns and rolls the save back until someone chooses Keep this time. A clash is another service window on that van, an install already on that van that day, the van marked off road / in for service / in for MOT on a resource of the same registration, or an open "not fit to drive" flag. Damage alone does not warn.

## Apply

1. Run `prechecks.sql`. It only reads.
2. Apply the migration.

No rows in install bookings, job sheets, or existing visits are updated.

## Rollback

`rollback.sql` restores the previous schedule, board, visit read, save wrapper, and overlap warning, then drops `svc.visit_vans`. Visits, assignees, and install bookings stay. Van choices on service visits are removed with the table.
