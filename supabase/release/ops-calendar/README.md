# Operations calendar

Migration `20261210120000_ops_schedule_calendar.sql`.

`public.ops_schedule` is still the schedule read. It now returns clock times and a stable `eventKey` so one job assigned to several people or a van is one block. Saturday and Sunday rows are included. The range can cover a month grid, up to 45 days. Labels and links are unchanged.

The schedule page draws a week time grid and a month grid from that read. Ticked resources are stored in the browser. Nothing is written to bookings, Cin7, or HubSpot.

## Apply

1. Run `prechecks.sql`. It only reads.
2. Apply `supabase/migrations/20261210120000_ops_schedule_calendar.sql`.

## Checks

`supabase/tests/service_schedule.sql` still checks the service label and now expects `startsAt`, `endsAt`, `durationMinutes`, `eventKey`, and the Saturday visit.

`supabase/tests/ops_schedule_calendar.sql` checks a shared visit, a 45-day read, rejection of a longer range, and that the read does not change `svc.visits`. Both scripts raise `RESULTS` and roll back. Run them on TEST, not production.

## Rollback

`rollback.sql` restores the previous function body. Weekend rows, clock fields, and month-length ranges disappear from the read. Install jobs, absences, van bookings, visits, and job sheets stay.

## Classification

The only change is the function body. Rollback does not delete data.
