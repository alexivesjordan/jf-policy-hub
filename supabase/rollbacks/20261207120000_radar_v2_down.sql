revoke update (
  outreach_status,
  next_follow_up,
  sales_notes,
  last_verified_at,
  last_verified_by,
  needs_reverification,
  archived_at,
  archived_by
) on table public.radar_opportunities from authenticated;

-- Rolls back 20261207120000_radar_v2.sql.
-- Drops the v2 tables, columns, view and functions, then restores the guard from 20261128600000.
-- Fails if a row has a null url or a source outside find-a-tender, contracts-finder and planit.
-- Does not drop pg_trgm. Test inside a transaction on TEST, then roll that transaction back.

drop view if exists public.radar_opportunity_list;

drop trigger if exists radar_opportunities_activity on public.radar_opportunities;
drop trigger if exists radar_team_members_guard on public.radar_team_members;
drop trigger if exists radar_team_members_activity on public.radar_team_members;
drop trigger if exists radar_tasks_activity on public.radar_tasks;

drop table if exists public.radar_tasks;
drop table if exists public.radar_team_members;
drop table if exists public.radar_outreach_log;
drop table if exists public.radar_outreach_drafts;
drop table if exists public.radar_activity;
drop table if exists public.radar_score_history;
drop table if exists public.radar_sources;
drop table if exists public.radar_research;
drop table if exists public.radar_contact_routes;
drop table if exists public.radar_contacts;
drop table if exists public.radar_saved_views;

alter table public.radar_opportunities
  drop column if exists search_text,
  drop column if exists company_id,
  drop column if exists headline,
  drop column if exists place,
  drop column if exists kind,
  drop column if exists project_status,
  drop column if exists expected_date,
  drop column if exists timing_text,
  drop column if exists est_value_low,
  drop column if exists est_value_high,
  drop column if exists value_basis,
  drop column if exists signal_date,
  drop column if exists score_factors,
  drop column if exists score_version,
  drop column if exists evidence_confidence,
  drop column if exists research_updated_at,
  drop column if exists origin,
  drop column if exists outreach_status,
  drop column if exists next_follow_up,
  drop column if exists sales_notes,
  drop column if exists last_verified_at,
  drop column if exists last_verified_by,
  drop column if exists needs_reverification,
  drop column if exists archived_at,
  drop column if exists archived_by,
  drop column if exists discovered_at;

drop table if exists public.radar_companies;

drop function if exists public.radar_bulk_update(uuid[], text, text);
drop function if exists public.radar_after_task();
drop function if exists public.radar_after_team_member();
drop function if exists public.radar_guard_team_member();
drop function if exists public.radar_after_opportunity();
drop function if exists public.radar_log_activity(uuid, text, text, text[]);
drop function if exists public.radar_place_from(text, text);
drop function if exists public.radar_name_key(text);
drop function if exists public.radar_priority_rank(integer);
drop function if exists public.radar_outreach_rank(text);
drop function if exists public.radar_status_rank(text);
drop function if exists public.radar_kind_ok(text);

alter table public.radar_opportunities drop constraint if exists radar_opportunities_source_check;
alter table public.radar_opportunities
  add constraint radar_opportunities_source_check
  check (source in ('find-a-tender', 'contracts-finder', 'planit'));

alter table public.radar_opportunities drop constraint if exists radar_opportunities_url_check;
alter table public.radar_opportunities alter column url set not null;
alter table public.radar_opportunities
  add constraint radar_opportunities_url_check
  check (url ~ '^https://');

-- Restored verbatim from 20261128600000_radar_planning_hubspot.sql.
create or replace function public.radar_guard_opportunity()
returns trigger
language plpgsql
set search_path = public
as $$
declare
  v_role text := coalesce(auth.jwt() ->> 'role', '');
begin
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
    then
      raise exception 'app: Those fields are set by the feed.';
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
