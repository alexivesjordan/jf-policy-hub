-- Read-only checks before 20261214120000_radar_screen.sql.
-- Expect radar_present, list_present and screen_columns_absent.

select to_regclass('public.radar_opportunities') is not null as radar_present;

select to_regclass('public.radar_opportunity_list') is not null as list_present;

select not exists (
  select 1
  from information_schema.columns
  where table_schema = 'public'
    and table_name = 'radar_opportunities'
    and column_name like 'screen%'
) as screen_columns_absent;

select count(*) as opportunities
from public.radar_opportunities;
