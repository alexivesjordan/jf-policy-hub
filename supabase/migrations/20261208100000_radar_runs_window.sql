-- A finished PlanIt slice records the dates it covered.
-- The next backfill starts at the latest window_end, so a 180-day run can resume.
-- Does not edit earlier migrations.
-- Rollback: supabase/rollbacks/20261208100000_radar_runs_window_down.sql

alter table public.radar_runs
  add column window_start date,
  add column window_end date,
  add constraint radar_runs_window_check check (
    window_end is null
    or (window_start is not null and window_start <= window_end)
  );

comment on column public.radar_runs.window_end is 'Exclusive end of a completed PlanIt slice. The next backfill starts here.';
