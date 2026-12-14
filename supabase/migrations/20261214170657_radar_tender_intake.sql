-- Wider Find a Tender intake settings, a pre-market flag, and a backfill run source.
-- Merges new CPV codes and keywords into radar_settings. Removes only 3742, 3744 and 452122.
-- Does not edit an earlier migration.
-- Rollback: supabase/rollbacks/20261214170657_radar_tender_intake_down.sql

create or replace function public.radar_keywords_ok(p_keywords text[])
returns boolean
language sql
immutable
set search_path = public
as $$
  select p_keywords is not null
    and cardinality(p_keywords) between 1 and 80
    and not exists (
      select 1
      from unnest(p_keywords) as keyword
      where length(btrim(keyword)) < 2 or length(btrim(keyword)) > 60
    );
$$;

update public.radar_settings as settings
set
  keywords = next.keywords,
  cpv_codes = next.cpv_codes
from (
  select
    (
      select coalesce(array_agg(distinct keyword), '{}')
      from unnest(current.keywords || array[
        'leisure', 'squash', 'reformer', 'cycling studio', 'studio', 'wellness', 'spin',
        'fitness studio', 'strength and conditioning', 'active lifestyles', 'active lives',
        'sports facilities', 'sports facility', 'fit-out', 'fit out', 'multi-use games area',
        'muga', 'changing rooms'
      ]::text[]) as keyword
      where length(btrim(keyword)) between 2 and 60
    ) as keywords,
    (
      select coalesce(array_agg(distinct code), '{}')
      from unnest((
        select coalesce(array_agg(distinct kept), '{}')
        from unnest(current.cpv_codes) as kept
        where kept <> all (array['3742', '3744', '452122']::text[])
      ) || array[
        '37400000', '37410000', '37420000', '37440000', '51121000',
        '45212000', '45212100', '45212110', '45212140', '45212200', '45212222', '45212290',
        '92600000', '92610000', '92620000'
      ]::text[]) as code
      where code ~ '^[0-9]{2,8}$'
    ) as cpv_codes
  from public.radar_settings as current
  where current.id
) as next
where settings.id
  and public.radar_keywords_ok(next.keywords)
  and public.radar_cpv_ok(next.cpv_codes);

alter table public.radar_opportunities
  add column if not exists pre_market boolean not null default false;

comment on column public.radar_opportunities.pre_market is 'Planning or preliminary market engagement notice.';

create index if not exists radar_opportunities_ocid_idx
  on public.radar_opportunities (source, ocid)
  where ocid is not null;

alter table public.radar_runs drop constraint if exists radar_runs_source_check;

alter table public.radar_runs
  add constraint radar_runs_source_check
  check (source in ('find-a-tender', 'contracts-finder', 'planit', 'find-a-tender-backfill'));

create or replace view public.radar_opportunity_list
with (security_invoker = true) as
select
  opportunity.id,
  opportunity.company_id,
  company.name as company_name,
  opportunity.headline,
  opportunity.title,
  opportunity.kind,
  opportunity.place,
  opportunity.region,
  opportunity.postcode,
  opportunity.buyer,
  opportunity.lpa,
  opportunity.score,
  case
    when opportunity.score >= 80 then 'hot'
    when opportunity.score >= 60 then 'warm'
    else 'cold'
  end as priority,
  public.radar_priority_rank(opportunity.score) as priority_rank,
  opportunity.est_value_low,
  opportunity.est_value_high,
  opportunity.project_status,
  public.radar_status_rank(opportunity.project_status) as project_status_rank,
  opportunity.timing_text,
  opportunity.expected_date,
  opportunity.outreach_status,
  public.radar_outreach_rank(opportunity.outreach_status) as outreach_rank,
  opportunity.owner_id,
  owner_profile.full_name as owner_name,
  opportunity.discovered_at,
  opportunity.next_follow_up,
  opportunity.status,
  opportunity.dismiss_reason,
  opportunity.archived_at,
  opportunity.source,
  opportunity.origin,
  opportunity.url,
  opportunity.hubspot_deal_url,
  opportunity.needs_reverification,
  (
    opportunity.needs_reverification
    or opportunity.last_verified_at is null
    or opportunity.last_verified_at < now() - interval '30 days'
  ) as requires_reverification,
  opportunity.search_text,
  (
    select count(distinct contact.id)::integer
    from public.radar_contacts contact
    where contact.opportunity_id = opportunity.id
      or (opportunity.company_id is not null and contact.company_id = opportunity.company_id)
  ) as contact_count,
  opportunity.screen_status,
  opportunity.screen_relevant,
  opportunity.screen_fit_score,
  opportunity.screen_category,
  opportunity.screen_reason,
  opportunity.screen_model,
  opportunity.screened_at,
  opportunity.screen_override,
  opportunity.screen_hidden,
  opportunity.pre_market
from public.radar_opportunities opportunity
left join public.radar_companies company on company.id = opportunity.company_id
left join public.profiles owner_profile on owner_profile.id = opportunity.owner_id;

comment on view public.radar_opportunity_list is 'One row per opportunity for the sales list. security_invoker so radar_opportunities RLS applies.';

grant select on table public.radar_opportunity_list to authenticated, service_role;
