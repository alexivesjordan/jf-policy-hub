-- Read-only checks before 20261207120000_radar_v2.sql.
-- Expect radar_present, guard_present, companies_absent and v2_columns_absent all true.
-- null_urls must be 0. foreign_sources must be 0.

select to_regclass('public.radar_opportunities') is not null as radar_present;

select exists (
  select 1 from pg_proc
  where pronamespace = 'public'::regnamespace
    and proname = 'radar_guard_opportunity'
) as guard_present;

select to_regclass('public.radar_companies') is null as companies_absent;

select not exists (
  select 1
  from information_schema.columns
  where table_schema = 'public'
    and table_name = 'radar_opportunities'
    and column_name in ('kind', 'outreach_status', 'headline', 'company_id')
) as v2_columns_absent;

select count(*) filter (where url is null) as null_urls,
       count(*) filter (where source not in ('find-a-tender', 'contracts-finder', 'planit')) as foreign_sources,
       count(*) as opportunities
from public.radar_opportunities;
