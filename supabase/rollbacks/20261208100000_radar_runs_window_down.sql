-- Drops the PlanIt slice cursor added by 20261208100000.
-- Forward: supabase/migrations/20261208100000_radar_runs_window.sql

alter table public.radar_runs drop constraint if exists radar_runs_window_check;
alter table public.radar_runs drop column if exists window_end;
alter table public.radar_runs drop column if exists window_start;
