-- Read only. Expect the widened codes to be absent and the keyword cap still 40.

select
  to_regclass('public.radar_opportunities') is not null as opportunities_present,
  not exists (
    select 1
    from information_schema.columns
    where table_schema = 'public'
      and table_name = 'radar_opportunities'
      and column_name = 'pre_market'
  ) as pre_market_absent,
  (
    select pg_get_constraintdef(oid) not like '%find-a-tender-backfill%'
    from pg_constraint
    where conname = 'radar_runs_source_check'
  ) as backfill_source_absent,
  (
    select pg_get_functiondef(p.oid) like '%between 1 and 40%'
    from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.proname = 'radar_keywords_ok'
  ) as keyword_cap_40,
  (
    select cardinality(keywords) as keywords
    from public.radar_settings
    where id
  ) as keyword_count,
  (
    select cpv_codes && array['3742', '3744', '452122']::text[]
    from public.radar_settings
    where id
  ) as redundant_codes_present;
