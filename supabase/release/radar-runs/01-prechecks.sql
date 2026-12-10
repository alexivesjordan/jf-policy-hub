-- Read-only checks before 20261207180000_radar_runs.sql.

select to_regclass('public.radar_opportunities') is not null as radar_present;
select to_regclass('public.radar_runs') is null as runs_absent;
select exists (
  select 1 from public.radar_settings where id and 'flooring' = any(exclusions)
) as flooring_still_excluded;
