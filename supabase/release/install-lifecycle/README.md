# Install lifecycle and ops schedule

Applied on TEST `jqdhkrlopmgbwbjebgxy` as `20261214221006` / `install_lifecycle`. Do not apply this to production `betcmpiriodyqvwgnoip`.

## Pre-checks

`supabase/release/install-lifecycle/01-prechecks.sql` expects `ops.installs`, the four-argument `install_book`, no `ops.install_work_tasks` table, and the previous status check that still lists `booked`.

## Release notes

- An install of 4 or more working days is created as Requested. Sales can choose any weekday. The dates are not held and the access form is not sent. Shorter installs still use the crew-free Monday–Friday rule from the lift and dates change.
- Sales and operations share one status list: Requested, Booked (Access form sent), Booked (Access form completed), QC, In progress, Completed (Awaiting feedback), Completed, Cancelled. Confirming a request, or booking a shorter install, sets Booked (Access form sent). Submitting the access form moves that to Booked (Access form completed). Completing the QC task moves Booked (Access form sent or completed) to QC. Starting the job still moves it to In progress. There is no feedback form, so Completed (Awaiting feedback) is set by operations.
- Existing `booked` and `scheduled` rows become Booked (Access form completed) when the access form was submitted, otherwise Booked (Access form sent). A before-save trigger maps any later write of the old `booked` or `scheduled` values onto that same pair, so older functions keep working.
- Quoting stays for a subcontractor quote that has not been awarded. It is not one of the eight lifecycle statuses.
- One-person jobs prefer the installer named Lewis when that person is free. Two-person jobs prefer Lewis and Christian. On TEST those are the resources `FIXTURE — Lewis` and `FIXTURE — Christian`. Operations editors can change installers and vehicles on the install page. A confirmed install can be saved onto a busy resource.
- Booking or confirming creates three tasks when they apply. Book hotel for installers goes to Alex Ives when the site is not local, due 7 days before 08:00 on the start date, or immediately when that moment has passed. QC check goes to the installers, due 24 hours before that start. Kit check goes to the installers, due 48 hours before, with the stair-climber, jigsaw blade, and sheeting checks. Order needed notifies the install notification recipients in the app. Moving the dates moves open deadlines. Cancelling closes open tasks. `completed_at` and `was_late` are stored when a task is completed after its deadline.
- The Flags block on the install page listed quote pricing notes copied onto the install. Nothing in booking, the schedule, tasks, or the access form reads that list. The notes stay on the row. The block is gone.
- Installs with no clock time render in the schedule's all-day row. Two installs for the same person on the same days sit side by side.
- Operations Installs is a filterable table: Requested, Upcoming, Current, Previous. A row opens the install.
- Changing Requested to Booked (Access form sent) asks "Are you sure you want to book this install for these dates?" and lists any clash with another install, a service visit, or an absence. Booking is still allowed. Saving a service visit onto an installer who is on an install uses the existing overlap warning and can still be confirmed.
- Security fix. `20261215084101_install_function_grants` revokes execute on `public.install_book(uuid, date, text, jsonb)` from PUBLIC and anon. authenticated and service_role keep it. #132 dropped the three-argument function and created the four-argument one without that revoke, so anon could call it. The same migration revokes the default PUBLIC execute grant on `ops.rewrite_legacy_install_status()` and `ops.advance_install_on_access()`. Every other function created or replaced in #132 and the lifecycle migrations already had that revoke.

## Tests

Rebased onto main after #132 (`6dfc1ba`). Migrations `20261214221006`, `20261214222313`, and `20261215084101` sort after `20261214172214` and `20261214180000`.

- `tsc --noEmit` passed.
- Vitest: 123 files, 574 tests passed, exit 0. The pallet PDF case still checks every pallet count from 1 to 30 and every line count from 1 to 160. It now yields the event loop after each pallet count, so the worker can answer Vitest's `onTaskUpdate` call. That call times out at 60 seconds when the sweep blocks the worker, which is what failed CI on main `6dfc1ba`. A separate forks pool would still block one worker. Assertions are unchanged. The eight-page invoice case passed in about 3 seconds.
- `supabase/tests/install_lifecycle.sql` on TEST after #132's schema: `RESULTS ok=5 fail=0`.
- On TEST, after the grant migration, anon calling `install_book` got `42501 permission denied for function install_book`. authenticated still entered the function and was refused by its own check. The rollback restored PUBLIC and anon execute: anon then entered `install_book`, and authenticated reached the trigger functions (`trigger functions can only be called as triggers`). The forward SQL was applied again and anon was denied once more.

## Rollback

`supabase/rollbacks/20261215084101_install_function_grants_down.sql` first. It grants execute on `install_book` back to PUBLIC and anon, and grants PUBLIC execute on the two trigger functions. Then `supabase/rollbacks/20261214221006_install_lifecycle_down.sql`, which drops those trigger functions.

The lifecycle rollback stops if a resource is on two installs the same day, or if any install is Requested, QC, or Completed (Awaiting feedback). Those rows have to be moved first. Booked (Access form sent) and Booked (Access form completed) both go back to `booked`. The old split between `booked` and `scheduled` is not recoverable.

After #132 was on TEST, the rollback was applied for real, then both forward files were run again. After the rollback the work-task table was gone, a 4-day Friday was blocked again, the working day stayed 9 hours, and the status check was the previous list. After the re-apply the work-task table was back, a 4-day Friday was allowed, and `install_booking_clashes` still refused field engineers. A later transaction ran the rollback, checked the 9-hour day, and rolled back, leaving the forward schema in place.

## Verdict

Ready for review on TEST once CI / verify, Pulse feature checks / verify, and Vercel are green. Production was not used. The grant rollback re-opens anon execute on `install_book`, so do not leave the rollback applied.

Destructive steps:

- The reservation primary key changes from `(resource_id, day)` to a row id, so two installs can share a person or van on one day. The rollback refuses while any such overlap exists.
- The rollback cannot restore which old rows were `scheduled` rather than `booked`.
- The rollback refuses while Requested, QC, or awaiting-feedback rows exist. Those statuses have nowhere to go in the previous check.
