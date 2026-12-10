-- Rolls back 20261207180000_radar_runs.sql.
-- Does not restore removed exclusion words or added keywords. Those are scoring defaults.
-- Test inside a transaction on TEST, then roll that transaction back.

drop table if exists public.radar_runs;
