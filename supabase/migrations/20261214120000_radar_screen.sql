-- AI screening columns for Opportunity Radar.
-- Stage 1 stays the keyword and CPV filter. Stage 2 stores a classifier result.
-- Existing rows stay not_screened. Does not edit an earlier migration.
-- Rollback: supabase/rollbacks/20261214120000_radar_screen_down.sql

alter table public.radar_opportunities
  add column if not exists screen_status text not null default 'not_screened',
  add column if not exists screen_relevant boolean,
  add column if not exists screen_fit_score smallint,
  add column if not exists screen_category text,
  add column if not exists screen_reason text,
  add column if not exists screen_model text,
  add column if not exists screened_at timestamptz,
  add column if not exists screen_override text,
  add column if not exists screen_override_at timestamptz,
  add column if not exists screen_override_by uuid;

alter table public.radar_opportunities
  add column if not exists screen_hidden boolean
  generated always as (
    case
      when screen_override = 'restored' then false
      when screen_override = 'rejected' then true
      when screen_status = 'rejected' then true
      else false
    end
  ) stored;

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'radar_opportunities_screen_override_by_fkey'
      and conrelid = 'public.radar_opportunities'::regclass
  ) then
    alter table public.radar_opportunities
      add constraint radar_opportunities_screen_override_by_fkey
      foreign key (screen_override_by) references public.profiles (id) on delete set null;
  end if;
end $$;

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'radar_opportunities_screen_result'
      and conrelid = 'public.radar_opportunities'::regclass
  ) then
    alter table public.radar_opportunities
      add constraint radar_opportunities_screen_result check (
        (
          screen_status = 'not_screened'
          and screen_relevant is null
          and screen_fit_score is null
          and screen_category is null
          and screen_reason is null
          and screen_model is null
          and screened_at is null
        )
        or (
          screen_status in ('relevant', 'rejected')
          and screen_relevant = (screen_status = 'relevant')
          and screen_fit_score between 0 and 100
          and screen_category in ('equipment_supply', 'installation', 'servicing', 'flooring_fitout', 'premises', 'not_a_fit')
          and length(btrim(screen_reason)) between 1 and 180
          and length(btrim(screen_model)) between 1 and 80
          and screened_at is not null
          and (screen_status = 'rejected' or screen_category <> 'not_a_fit')
        )
      );
  end if;
end $$;

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'radar_opportunities_screen_override'
      and conrelid = 'public.radar_opportunities'::regclass
  ) then
    alter table public.radar_opportunities
      add constraint radar_opportunities_screen_override check (
        (
          screen_override is null
          and screen_override_at is null
          and screen_override_by is null
        )
        or (
          screen_override in ('restored', 'rejected')
          and screen_override_at is not null
        )
      );
  end if;
end $$;

comment on column public.radar_opportunities.screen_status is
  'Classifier result. not_screened means the model did not run.';
comment on column public.radar_opportunities.screen_hidden is
  'True when the row is hidden from the open list. A restore shows it. A user reject hides it.';

create index if not exists radar_opportunities_screen_queue_idx
  on public.radar_opportunities (discovered_at desc, id)
  where screen_status = 'not_screened';

create index if not exists radar_opportunities_screen_hidden_idx
  on public.radar_opportunities (discovered_at desc, id)
  where screen_hidden;

create index if not exists radar_opportunities_screen_override_by_idx
  on public.radar_opportunities (screen_override_by);

create or replace function public.radar_guard_opportunity()
returns trigger
language plpgsql
set search_path = public
as $$
declare
  v_role text := coalesce(auth.jwt() ->> 'role', '');
begin
  if new.kind is null then
    new.kind := case when new.opportunity_type = 'planning' then 'planning' else 'tender' end;
  end if;
  if new.headline is null or btrim(new.headline) = '' then
    new.headline := new.title;
  end if;
  if new.project_status is null then
    new.project_status := case
      when new.opportunity_type = 'tender' then 'tendering'
      when new.decision_status in ('Permitted', 'Conditions') then 'planning_granted'
      else 'unknown'
    end;
  end if;
  if new.discovered_at is null then
    new.discovered_at := coalesce(new.ingested_at, now());
  end if;

  if tg_op = 'UPDATE' and v_role in ('authenticated', 'anon') then
    if new.source is distinct from old.source
      or new.notice_id is distinct from old.notice_id
      or new.ocid is distinct from old.ocid
      or new.title is distinct from old.title
      or new.buyer is distinct from old.buyer
      or new.value_amount is distinct from old.value_amount
      or new.value_currency is distinct from old.value_currency
      or new.deadline is distinct from old.deadline
      or new.expected_award_date is distinct from old.expected_award_date
      or new.cpv_codes is distinct from old.cpv_codes
      or new.region is distinct from old.region
      or new.url is distinct from old.url
      or new.raw_payload is distinct from old.raw_payload
      or new.score is distinct from old.score
      or new.match_reasons is distinct from old.match_reasons
      or new.published_at is distinct from old.published_at
      or new.description is distinct from old.description
      or new.ingested_at is distinct from old.ingested_at
      or new.opportunity_type is distinct from old.opportunity_type
      or new.decision_status is distinct from old.decision_status
      or new.decision_date is distinct from old.decision_date
      or new.lpa is distinct from old.lpa
      or new.site_address is distinct from old.site_address
      or new.postcode is distinct from old.postcode
      or new.applicant is distinct from old.applicant
      or new.agent is distinct from old.agent
      or new.scope_summary is distinct from old.scope_summary
      or new.facility_types is distinct from old.facility_types
      or new.contact_name is distinct from old.contact_name
      or new.contact_email is distinct from old.contact_email
      or new.contact_phone is distinct from old.contact_phone
      or new.company_id is distinct from old.company_id
      or new.headline is distinct from old.headline
      or new.place is distinct from old.place
      or new.kind is distinct from old.kind
      or new.project_status is distinct from old.project_status
      or new.expected_date is distinct from old.expected_date
      or new.timing_text is distinct from old.timing_text
      or new.est_value_low is distinct from old.est_value_low
      or new.est_value_high is distinct from old.est_value_high
      or new.value_basis is distinct from old.value_basis
      or new.signal_date is distinct from old.signal_date
      or new.score_factors is distinct from old.score_factors
      or new.score_version is distinct from old.score_version
      or new.evidence_confidence is distinct from old.evidence_confidence
      or new.research_updated_at is distinct from old.research_updated_at
      or new.origin is distinct from old.origin
      or new.discovered_at is distinct from old.discovered_at
      or new.screen_status is distinct from old.screen_status
      or new.screen_relevant is distinct from old.screen_relevant
      or new.screen_fit_score is distinct from old.screen_fit_score
      or new.screen_category is distinct from old.screen_category
      or new.screen_reason is distinct from old.screen_reason
      or new.screen_model is distinct from old.screen_model
      or new.screened_at is distinct from old.screened_at
    then
      raise exception 'app: Those fields are set by the feed.';
    end if;
    if new.screen_override is null then
      new.screen_override_at := null;
      new.screen_override_by := null;
    elsif new.screen_override not in ('restored', 'rejected') then
      raise exception 'app: That screening choice is not available.';
    elsif new.screen_override is distinct from old.screen_override
      or new.screen_override_by is distinct from old.screen_override_by then
      if new.screen_override_by is distinct from auth.uid() then
        raise exception 'app: That screening choice is not available.';
      end if;
      if new.screen_override_at is null then
        new.screen_override_at := now();
      end if;
    end if;
  end if;

  if new.status = 'dismissed' and coalesce(btrim(new.dismiss_reason), '') = '' then
    raise exception 'app: A dismissed opportunity needs a reason.';
  end if;
  if new.status is distinct from 'dismissed' then
    new.dismiss_reason := null;
  end if;
  if new.status = 'pushed_to_hubspot' and (
    coalesce(btrim(new.hubspot_deal_id), '') = ''
    or not exists (
      select 1 from public.radar_hubspot_intents intent
      where intent.opportunity_id = new.id and intent.status = 'succeeded'
    )
  ) then
    raise exception 'app: Create the HubSpot deal before marking this pushed.';
  end if;
  if tg_op = 'UPDATE' and old.status = 'pushed_to_hubspot' and new.status is distinct from 'pushed_to_hubspot' then
    raise exception 'app: A pushed opportunity stays pushed. HubSpot owns the deal.';
  end if;
  if new.owner_id is not null and (tg_op = 'INSERT' or new.owner_id is distinct from old.owner_id) then
    if public.workspace_level(new.owner_id, 'sales') not in ('view', 'edit', 'admin') then
      raise exception 'app: Choose a sales colleague.';
    end if;
  end if;
  return new;
end;
$$;

create or replace function public.radar_after_opportunity()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_fields text[] := '{}'::text[];
begin
  if tg_op <> 'UPDATE' then
    return new;
  end if;
  if new.owner_id is distinct from old.owner_id then
    perform public.radar_log_activity(new.id, 'owner', 'Owner set', array['owner_id']);
  end if;
  if new.outreach_status is distinct from old.outreach_status or new.next_follow_up is distinct from old.next_follow_up then
    perform public.radar_log_activity(new.id, 'outreach', 'Outreach updated', array['outreach_status', 'next_follow_up']);
  end if;
  if new.status is distinct from old.status then
    perform public.radar_log_activity(new.id, 'status', 'Status updated', array['status']);
  end if;
  if new.archived_at is distinct from old.archived_at then
    perform public.radar_log_activity(
      new.id,
      'status',
      case when new.archived_at is null then 'Restored' else 'Archived' end,
      array['archived_at']
    );
  end if;
  if new.sales_notes is distinct from old.sales_notes then
    perform public.radar_log_activity(new.id, 'note', 'Note saved', array['sales_notes']);
  end if;
  if new.last_verified_at is distinct from old.last_verified_at or new.needs_reverification is distinct from old.needs_reverification then
    perform public.radar_log_activity(new.id, 'verify', 'Verification updated', array['last_verified_at']);
  end if;
  if new.hubspot_deal_id is distinct from old.hubspot_deal_id then
    perform public.radar_log_activity(new.id, 'status', 'HubSpot deal linked', array['hubspot_deal_id']);
  end if;
  if new.screen_override is distinct from old.screen_override then
    perform public.radar_log_activity(
      new.id,
      'status',
      case
        when new.screen_override = 'restored' then 'Screening restored'
        when new.screen_override = 'rejected' then 'Screening rejected'
        else 'Screening override cleared'
      end,
      array['screen_override']
    );
  end if;
  if new.title is distinct from old.title then v_fields := v_fields || array['title']; end if;
  if new.buyer is distinct from old.buyer then v_fields := v_fields || array['buyer']; end if;
  if new.description is distinct from old.description then v_fields := v_fields || array['description']; end if;
  if new.score is distinct from old.score then v_fields := v_fields || array['score']; end if;
  if new.match_reasons is distinct from old.match_reasons then v_fields := v_fields || array['match_reasons']; end if;
  if new.score_factors is distinct from old.score_factors then v_fields := v_fields || array['score_factors']; end if;
  if new.headline is distinct from old.headline then v_fields := v_fields || array['headline']; end if;
  if new.place is distinct from old.place then v_fields := v_fields || array['place']; end if;
  if new.region is distinct from old.region then v_fields := v_fields || array['region']; end if;
  if new.kind is distinct from old.kind then v_fields := v_fields || array['kind']; end if;
  if new.project_status is distinct from old.project_status then v_fields := v_fields || array['project_status']; end if;
  if new.expected_date is distinct from old.expected_date then v_fields := v_fields || array['expected_date']; end if;
  if new.timing_text is distinct from old.timing_text then v_fields := v_fields || array['timing_text']; end if;
  if new.est_value_low is distinct from old.est_value_low then v_fields := v_fields || array['est_value_low']; end if;
  if new.est_value_high is distinct from old.est_value_high then v_fields := v_fields || array['est_value_high']; end if;
  if new.value_basis is distinct from old.value_basis then v_fields := v_fields || array['value_basis']; end if;
  if new.signal_date is distinct from old.signal_date then v_fields := v_fields || array['signal_date']; end if;
  if new.company_id is distinct from old.company_id then v_fields := v_fields || array['company_id']; end if;
  if new.url is distinct from old.url then v_fields := v_fields || array['url']; end if;
  if new.deadline is distinct from old.deadline then v_fields := v_fields || array['deadline']; end if;
  if new.decision_status is distinct from old.decision_status then v_fields := v_fields || array['decision_status']; end if;
  if new.postcode is distinct from old.postcode then v_fields := v_fields || array['postcode']; end if;
  if new.evidence_confidence is distinct from old.evidence_confidence then v_fields := v_fields || array['evidence_confidence']; end if;
  if cardinality(v_fields) > 0 then
    perform public.radar_log_activity(
      new.id,
      'research',
      'Research updated (' || cardinality(v_fields) || ' fields)',
      v_fields
    );
  end if;
  return new;
end;
$$;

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
  opportunity.screen_hidden
from public.radar_opportunities opportunity
left join public.radar_companies company on company.id = opportunity.company_id
left join public.profiles owner_profile on owner_profile.id = opportunity.owner_id;

comment on view public.radar_opportunity_list is 'One row per opportunity for the sales list. security_invoker so radar_opportunities RLS applies.';

grant select on table public.radar_opportunity_list to authenticated, service_role;

grant update (screen_override, screen_override_at, screen_override_by)
  on table public.radar_opportunities to authenticated;
