set search_path = public, extensions;

-- Opportunity Radar v2 data model.
-- Extends radar_opportunities and adds the side tables. Does not edit earlier migrations.
-- Helpers are created before every constraint, view, or function that calls them.
-- Existing rows are backfilled before the after-update activity trigger, so each row
-- gets one import activity row and not a second research diff.

create or replace function public.radar_kind_ok(p_kind text)
returns boolean
language sql
immutable
set search_path = public
as $$
  select p_kind in (
    'tender', 'planning', 'new_opening', 'expansion', 'new_development', 'refurbishment'
  );
$$;

create or replace function public.radar_status_rank(p_status text)
returns integer
language sql
immutable
set search_path = public
as $$
  select case p_status
    when 'signal' then 10
    when 'planning_submitted' then 20
    when 'planning_granted' then 30
    when 'tendering' then 35
    when 'premises_secured' then 40
    when 'fit_out' then 50
    when 'opening_soon' then 60
    when 'open' then 70
    when 'awarded' then 80
    else 0
  end;
$$;

create or replace function public.radar_outreach_rank(p_status text)
returns integer
language sql
immutable
set search_path = public
as $$
  select case p_status
    when 'not_contacted' then 1
    when 'contacted' then 2
    when 'replied' then 3
    when 'meeting' then 4
    when 'quoted' then 5
    when 'won' then 6
    when 'lost' then 7
    else 0
  end;
$$;

create or replace function public.radar_priority_rank(p_score integer)
returns integer
language sql
immutable
set search_path = public
as $$
  select case
    when coalesce(p_score, 0) >= 80 then 3
    when coalesce(p_score, 0) >= 60 then 2
    else 1
  end;
$$;

create or replace function public.radar_name_key(p_name text)
returns text
language sql
immutable
set search_path = public
as $$
  select nullif(btrim(regexp_replace(lower(coalesce(p_name, '')), '[^a-z0-9]+', ' ', 'g')), '');
$$;

create or replace function public.radar_place_from(p_address text, p_lpa text)
returns text
language sql
immutable
set search_path = public
as $$
  select coalesce(
    nullif(btrim(p_lpa), ''),
    nullif(btrim(regexp_replace(coalesce(p_address, ''), '\m[A-Z]{1,2}[0-9][A-Z0-9]?\s*[0-9][A-Z]{2}\M', '', 'i')), '')
  );
$$;

revoke all on function public.radar_kind_ok(text) from public, anon;
revoke all on function public.radar_status_rank(text) from public, anon;
revoke all on function public.radar_outreach_rank(text) from public, anon;
revoke all on function public.radar_priority_rank(integer) from public, anon;
revoke all on function public.radar_name_key(text) from public, anon;
revoke all on function public.radar_place_from(text, text) from public, anon;
grant execute on function public.radar_kind_ok(text) to authenticated, service_role;
grant execute on function public.radar_status_rank(text) to authenticated, service_role;
grant execute on function public.radar_outreach_rank(text) to authenticated, service_role;
grant execute on function public.radar_priority_rank(integer) to authenticated, service_role;
grant execute on function public.radar_name_key(text) to authenticated, service_role;
grant execute on function public.radar_place_from(text, text) to authenticated, service_role;

create extension if not exists pg_trgm with schema extensions;

create table public.radar_companies (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(btrim(name)) > 0),
  name_key text not null unique check (length(btrim(name_key)) > 0),
  website text check (website is null or website ~ '^https://'),
  sector text,
  business_type text,
  customer_type text check (
    customer_type is null or customer_type in (
      'gym_operator', 'leisure_trust', 'school', 'university', 'hotel',
      'corporate', 'public_sector', 'developer', 'other'
    )
  ),
  city text,
  region text,
  country text,
  companies_house_no text,
  sic_codes text[] not null default '{}',
  ops_customer_id uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

comment on table public.radar_companies is 'Buyer or operator linked to radar opportunities. ops_customer_id is a soft link, not a foreign key.';
comment on column public.radar_companies.ops_customer_id is 'Optional match to ops.customers. No cross-schema foreign key.';

create table public.radar_contacts (
  id uuid primary key default gen_random_uuid(),
  company_id uuid references public.radar_companies (id) on delete cascade,
  opportunity_id uuid references public.radar_opportunities (id) on delete cascade,
  name text not null check (length(btrim(name)) > 0),
  role text,
  email text check (email is null or email ~ '^[^@[:space:]]+@[^@[:space:]]+$'),
  phone text,
  linkedin_url text check (linkedin_url is null or linkedin_url ~ '^https://'),
  source_url text check (source_url is null or source_url ~ '^https://'),
  verification text not null default 'unverified' check (verification in ('verified', 'named_only', 'unverified')),
  verification_note text,
  is_decision_maker boolean not null default false,
  origin text not null default 'manual' check (origin in ('feed', 'import', 'manual')),
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  constraint radar_contacts_subject check (company_id is not null or opportunity_id is not null)
);

comment on table public.radar_contacts is 'Published business contact details only. Record source_url. Delete removes the row.';

create table public.radar_contact_routes (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.radar_companies (id) on delete cascade,
  kind text not null check (kind in ('form', 'email', 'phone', 'portal', 'social')),
  value text not null check (length(btrim(value)) > 0),
  verification text not null default 'unverified' check (verification in ('verified', 'named_only', 'unverified')),
  note text,
  origin text not null default 'manual' check (origin in ('feed', 'import', 'manual')),
  created_at timestamptz not null default now()
);

create table public.radar_research (
  opportunity_id uuid primary key references public.radar_opportunities (id) on delete cascade,
  summary text not null default '',
  buying_signal text not null default '',
  next_action text not null default '',
  messaging_angle text not null default '',
  personalisation_hook text not null default '',
  draft_subject text not null default '',
  draft_body text not null default '',
  equipment_verified text[] not null default '{}',
  equipment_inferred text[] not null default '{}',
  product_fit text[] not null default '{}',
  objections text not null default '',
  incumbent_supplier text not null default '',
  sales_angle text not null default '',
  evidence_quote text not null default '',
  research_notes text not null default '',
  facts jsonb not null default '[]'::jsonb check (jsonb_typeof(facts) = 'array'),
  updated_at timestamptz not null default now()
);

create table public.radar_outreach_drafts (
  opportunity_id uuid primary key references public.radar_opportunities (id) on delete cascade,
  subject text not null default '',
  body text not null default '',
  updated_by uuid references public.profiles (id) on delete set null,
  updated_at timestamptz not null default now()
);

create table public.radar_sources (
  id uuid primary key default gen_random_uuid(),
  opportunity_id uuid not null references public.radar_opportunities (id) on delete cascade,
  url text not null check (url ~ '^https://'),
  domain text generated always as (substring(url from 'https://([^/]+)')) stored,
  kind text not null check (kind in (
    'planning', 'tender', 'news', 'operator_site', 'companies_house', 'property_news', 'directory', 'other'
  )),
  title text not null default '',
  published_at timestamptz,
  retrieved_at timestamptz not null default now(),
  constraint radar_sources_once unique (opportunity_id, url)
);

create table public.radar_score_history (
  id uuid primary key default gen_random_uuid(),
  opportunity_id uuid not null references public.radar_opportunities (id) on delete cascade,
  score smallint not null check (score between 0 and 100),
  factors jsonb not null default '[]'::jsonb check (jsonb_typeof(factors) = 'array'),
  version text not null,
  scored_at timestamptz not null default now(),
  run_id uuid
);

create table public.radar_activity (
  id uuid primary key default gen_random_uuid(),
  opportunity_id uuid not null references public.radar_opportunities (id) on delete cascade,
  category text not null check (category in (
    'import', 'research', 'owner', 'outreach', 'status', 'note', 'task', 'verify', 'team', 'message'
  )),
  actor_id uuid references public.profiles (id) on delete set null,
  summary text not null check (length(btrim(summary)) > 0),
  fields text[] not null default '{}',
  created_at timestamptz not null default now()
);

comment on table public.radar_activity is 'Append-only. Inserts go through radar_log_activity or triggers. A null actor is System.';

create table public.radar_outreach_log (
  id uuid primary key default gen_random_uuid(),
  opportunity_id uuid not null references public.radar_opportunities (id) on delete cascade,
  channel text not null check (channel in ('email', 'linkedin', 'call', 'other')),
  subject text not null default '',
  body text not null default '',
  logged_by uuid references public.profiles (id) on delete set null,
  logged_at timestamptz not null default now()
);

comment on table public.radar_outreach_log is 'A record that someone logged a message. Nothing is sent.';

create table public.radar_team_members (
  opportunity_id uuid not null references public.radar_opportunities (id) on delete cascade,
  profile_id uuid not null references public.profiles (id) on delete cascade,
  added_by uuid references public.profiles (id) on delete set null,
  added_at timestamptz not null default now(),
  primary key (opportunity_id, profile_id)
);

create table public.radar_tasks (
  id uuid primary key default gen_random_uuid(),
  opportunity_id uuid not null references public.radar_opportunities (id) on delete cascade,
  title text not null check (length(btrim(title)) > 0 and length(title) <= 200),
  due_on date,
  assignee_id uuid references public.profiles (id) on delete set null,
  created_by uuid references public.profiles (id) on delete set null,
  completed_at timestamptz,
  created_at timestamptz not null default now()
);

create table public.radar_saved_views (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references public.profiles (id) on delete cascade,
  name text not null check (length(btrim(name)) between 1 and 80),
  query text not null check (length(query) <= 2000),
  shared boolean not null default false,
  created_at timestamptz not null default now()
);

create index radar_companies_name_trgm on public.radar_companies using gin (name gin_trgm_ops);
create unique index radar_companies_house_idx on public.radar_companies (companies_house_no) where companies_house_no is not null;
create index radar_contacts_company_idx on public.radar_contacts (company_id);
create index radar_contacts_opportunity_idx on public.radar_contacts (opportunity_id);
create index radar_contacts_created_by_idx on public.radar_contacts (created_by);
create index radar_contact_routes_company_idx on public.radar_contact_routes (company_id);
create index radar_sources_opportunity_idx on public.radar_sources (opportunity_id);
create index radar_score_history_opportunity_idx on public.radar_score_history (opportunity_id, scored_at desc);
create index radar_activity_opportunity_idx on public.radar_activity (opportunity_id, created_at desc);
create index radar_activity_actor_idx on public.radar_activity (actor_id);
create index radar_outreach_log_opportunity_idx on public.radar_outreach_log (opportunity_id, logged_at desc);
create index radar_outreach_log_logged_by_idx on public.radar_outreach_log (logged_by);
create index radar_outreach_drafts_updated_by_idx on public.radar_outreach_drafts (updated_by);
create index radar_team_members_profile_idx on public.radar_team_members (profile_id);
create index radar_team_members_added_by_idx on public.radar_team_members (added_by);
create index radar_tasks_opportunity_idx on public.radar_tasks (opportunity_id, due_on) where completed_at is null;
create index radar_tasks_assignee_idx on public.radar_tasks (assignee_id);
create index radar_tasks_created_by_idx on public.radar_tasks (created_by);
create index radar_saved_views_owner_idx on public.radar_saved_views (owner_id);

alter table public.radar_opportunities drop constraint if exists radar_opportunities_source_check;
alter table public.radar_opportunities
  add constraint radar_opportunities_source_check
  check (source in (
    'find-a-tender', 'contracts-finder', 'planit',
    'planindex', 'companies-house', 'news', 'operator-site', 'import', 'manual'
  ));

alter table public.radar_opportunities alter column url drop not null;
alter table public.radar_opportunities drop constraint if exists radar_opportunities_url_check;
alter table public.radar_opportunities
  add constraint radar_opportunities_url_check
  check (url is null or url ~ '^https://');

alter table public.radar_opportunities
  add column company_id uuid references public.radar_companies (id) on delete set null,
  add column headline text,
  add column place text,
  add column kind text,
  add column project_status text,
  add column expected_date date,
  add column timing_text text,
  add column est_value_low numeric(18, 2),
  add column est_value_high numeric(18, 2),
  add column value_basis text,
  add column signal_date date,
  add column score_factors jsonb not null default '[]'::jsonb,
  add column score_version text not null default 'rules-v1',
  add column evidence_confidence text,
  add column research_updated_at timestamptz,
  add column origin text not null default 'feed',
  add column outreach_status text not null default 'not_contacted',
  add column next_follow_up date,
  add column sales_notes text,
  add column last_verified_at timestamptz,
  add column last_verified_by uuid references public.profiles (id) on delete set null,
  add column needs_reverification boolean not null default false,
  add column archived_at timestamptz,
  add column archived_by uuid references public.profiles (id) on delete set null,
  add column discovered_at timestamptz;

alter table public.radar_opportunities
  add constraint radar_opportunities_kind_check check (kind is null or public.radar_kind_ok(kind)),
  add constraint radar_opportunities_project_status_check check (
    project_status is null or project_status in (
      'signal', 'planning_submitted', 'planning_granted', 'premises_secured', 'fit_out',
      'opening_soon', 'open', 'tendering', 'awarded', 'unknown'
    )
  ),
  add constraint radar_opportunities_value_range_check check (
    (est_value_low is null or est_value_low >= 0)
    and (est_value_high is null or est_value_high >= 0)
    and (est_value_low is null or est_value_high is null or est_value_low <= est_value_high)
  ),
  add constraint radar_opportunities_factors_check check (jsonb_typeof(score_factors) = 'array'),
  add constraint radar_opportunities_confidence_check check (
    evidence_confidence is null or evidence_confidence in ('high', 'medium', 'low')
  ),
  add constraint radar_opportunities_origin_check check (origin in ('feed', 'import', 'manual')),
  add constraint radar_opportunities_outreach_check check (
    outreach_status in ('not_contacted', 'contacted', 'replied', 'meeting', 'quoted', 'won', 'lost')
  ),
  add constraint radar_opportunities_notes_check check (sales_notes is null or char_length(sales_notes) <= 5000);

alter table public.radar_opportunities
  add column search_text text generated always as (
    coalesce(headline, '') || ' ' || coalesce(title, '') || ' ' || coalesce(place, '') || ' ' ||
    coalesce(postcode, '') || ' ' || coalesce(lpa, '') || ' ' || coalesce(buyer, '') || ' ' ||
    coalesce(site_address, '')
  ) stored;

create index radar_opportunities_company_idx on public.radar_opportunities (company_id);
create index radar_opportunities_verified_by_idx on public.radar_opportunities (last_verified_by);
create index radar_opportunities_archived_by_idx on public.radar_opportunities (archived_by);
create index radar_opportunities_search_trgm on public.radar_opportunities using gin (search_text gin_trgm_ops);
create index radar_opportunities_list_idx on public.radar_opportunities (score desc, discovered_at desc, id);
create index radar_opportunities_follow_up_idx on public.radar_opportunities (next_follow_up) where archived_at is null;

-- Backfill before the activity trigger so the historical import row is the only one.
insert into public.radar_companies (name, name_key, region)
select distinct on (keyed.key) keyed.name, keyed.key, keyed.region
from (
  select
    coalesce(nullif(btrim(applicant), ''), nullif(btrim(buyer), ''), 'Unknown') as name,
    coalesce(public.radar_name_key(coalesce(nullif(btrim(applicant), ''), nullif(btrim(buyer), ''))), 'unknown') as key,
    region
  from public.radar_opportunities
) keyed
order by keyed.key, keyed.name
on conflict (name_key) do nothing;

update public.radar_opportunities opportunity
set
  kind = case when opportunity.opportunity_type = 'planning' then 'planning' else 'tender' end,
  project_status = case
    when opportunity.opportunity_type = 'tender' then 'tendering'
    when opportunity.decision_status in ('Permitted', 'Conditions') then 'planning_granted'
    else 'unknown'
  end,
  company_id = company.id,
  headline = opportunity.title,
  place = public.radar_place_from(opportunity.site_address, opportunity.lpa),
  est_value_low = opportunity.value_amount,
  est_value_high = opportunity.value_amount,
  expected_date = case when opportunity.opportunity_type = 'tender' then opportunity.deadline::date else null end,
  signal_date = coalesce(opportunity.decision_date, opportunity.published_at::date),
  outreach_status = 'not_contacted',
  score_version = 'rules-v1',
  origin = 'feed',
  discovered_at = opportunity.ingested_at,
  score_factors = coalesce((
    select jsonb_agg(jsonb_build_object(
      'key', 'legacy',
      'label', reason,
      'value', reason,
      'points', 0,
      'reason', reason
    ))
    from unnest(opportunity.match_reasons) as reason
  ), '[]'::jsonb)
from public.radar_companies company
where company.name_key = coalesce(
  public.radar_name_key(coalesce(nullif(btrim(opportunity.applicant), ''), nullif(btrim(opportunity.buyer), ''))),
  'unknown'
);

update public.radar_opportunities
set
  kind = coalesce(kind, case when opportunity_type = 'planning' then 'planning' else 'tender' end),
  project_status = coalesce(project_status, 'unknown'),
  headline = coalesce(nullif(btrim(headline), ''), title),
  discovered_at = coalesce(discovered_at, ingested_at),
  outreach_status = coalesce(outreach_status, 'not_contacted'),
  score_version = coalesce(score_version, 'rules-v1'),
  origin = coalesce(origin, 'feed')
where kind is null
   or project_status is null
   or headline is null
   or btrim(headline) = ''
   or discovered_at is null;

insert into public.radar_score_history (opportunity_id, score, factors, version, scored_at)
select id, score, score_factors, 'rules-v1', ingested_at
from public.radar_opportunities;

insert into public.radar_activity (opportunity_id, category, actor_id, summary, fields, created_at)
select id, 'import', null, 'Imported', '{}', ingested_at
from public.radar_opportunities;

insert into public.radar_sources (opportunity_id, url, kind, title, published_at, retrieved_at)
select
  id,
  url,
  case when opportunity_type = 'planning' then 'planning' else 'tender' end,
  title,
  published_at,
  ingested_at
from public.radar_opportunities
where url is not null
on conflict (opportunity_id, url) do nothing;

alter table public.radar_opportunities alter column kind set not null;
alter table public.radar_opportunities alter column project_status set not null;
alter table public.radar_opportunities alter column headline set not null;
alter table public.radar_opportunities alter column discovered_at set default now();
alter table public.radar_opportunities alter column discovered_at set not null;

create or replace function public.radar_log_activity(
  p_opportunity uuid,
  p_category text,
  p_summary text,
  p_fields text[] default '{}'::text[]
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_id uuid;
  v_role text := coalesce(auth.jwt() ->> 'role', '');
begin
  if p_category not in (
    'import', 'research', 'owner', 'outreach', 'status', 'note', 'task', 'verify', 'team', 'message'
  ) then
    raise exception 'app: That activity is not available.';
  end if;
  if coalesce(btrim(p_summary), '') = '' then
    raise exception 'app: Activity needs a summary.';
  end if;
  if v_role in ('authenticated', 'anon') and not public.workspace_can('sales', 'edit') then
    raise exception 'app: Sales edit is required.';
  end if;
  if not exists (select 1 from public.radar_opportunities where id = p_opportunity) then
    raise exception 'app: That opportunity is not available.';
  end if;
  insert into public.radar_activity (opportunity_id, category, actor_id, summary, fields)
  values (p_opportunity, p_category, auth.uid(), left(btrim(p_summary), 500), coalesce(p_fields, '{}'::text[]))
  returning id into v_id;
  return v_id;
end;
$$;

revoke all on function public.radar_log_activity(uuid, text, text, text[]) from public, anon;
grant execute on function public.radar_log_activity(uuid, text, text, text[]) to authenticated, service_role;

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
  if new.title is distinct from old.title then v_fields := v_fields || 'title'; end if;
  if new.buyer is distinct from old.buyer then v_fields := v_fields || 'buyer'; end if;
  if new.description is distinct from old.description then v_fields := v_fields || 'description'; end if;
  if new.score is distinct from old.score then v_fields := v_fields || 'score'; end if;
  if new.match_reasons is distinct from old.match_reasons then v_fields := v_fields || 'match_reasons'; end if;
  if new.score_factors is distinct from old.score_factors then v_fields := v_fields || 'score_factors'; end if;
  if new.headline is distinct from old.headline then v_fields := v_fields || 'headline'; end if;
  if new.place is distinct from old.place then v_fields := v_fields || 'place'; end if;
  if new.region is distinct from old.region then v_fields := v_fields || 'region'; end if;
  if new.kind is distinct from old.kind then v_fields := v_fields || 'kind'; end if;
  if new.project_status is distinct from old.project_status then v_fields := v_fields || 'project_status'; end if;
  if new.expected_date is distinct from old.expected_date then v_fields := v_fields || 'expected_date'; end if;
  if new.timing_text is distinct from old.timing_text then v_fields := v_fields || 'timing_text'; end if;
  if new.est_value_low is distinct from old.est_value_low then v_fields := v_fields || 'est_value_low'; end if;
  if new.est_value_high is distinct from old.est_value_high then v_fields := v_fields || 'est_value_high'; end if;
  if new.value_basis is distinct from old.value_basis then v_fields := v_fields || 'value_basis'; end if;
  if new.signal_date is distinct from old.signal_date then v_fields := v_fields || 'signal_date'; end if;
  if new.company_id is distinct from old.company_id then v_fields := v_fields || 'company_id'; end if;
  if new.url is distinct from old.url then v_fields := v_fields || 'url'; end if;
  if new.deadline is distinct from old.deadline then v_fields := v_fields || 'deadline'; end if;
  if new.decision_status is distinct from old.decision_status then v_fields := v_fields || 'decision_status'; end if;
  if new.postcode is distinct from old.postcode then v_fields := v_fields || 'postcode'; end if;
  if new.evidence_confidence is distinct from old.evidence_confidence then v_fields := v_fields || 'evidence_confidence'; end if;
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

create trigger radar_opportunities_activity
after update on public.radar_opportunities
for each row execute function public.radar_after_opportunity();

create or replace function public.radar_guard_team_member()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if public.workspace_level(new.profile_id, 'sales') not in ('view', 'edit', 'admin') then
    raise exception 'app: Choose a sales colleague.';
  end if;
  return new;
end;
$$;

create trigger radar_team_members_guard
before insert or update on public.radar_team_members
for each row execute function public.radar_guard_team_member();

create or replace function public.radar_after_team_member()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if tg_op = 'INSERT' then
    perform public.radar_log_activity(new.opportunity_id, 'team', 'Team member added', array['profile_id']);
    return new;
  end if;
  perform public.radar_log_activity(old.opportunity_id, 'team', 'Team member removed', array['profile_id']);
  return old;
end;
$$;

create trigger radar_team_members_activity
after insert or delete on public.radar_team_members
for each row execute function public.radar_after_team_member();

create or replace function public.radar_after_task()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if tg_op = 'INSERT' then
    perform public.radar_log_activity(new.opportunity_id, 'task', 'Task added', array['title']);
    return new;
  end if;
  if new.completed_at is distinct from old.completed_at and new.completed_at is not null then
    perform public.radar_log_activity(new.opportunity_id, 'task', 'Task completed', array['completed_at']);
  end if;
  return new;
end;
$$;

create trigger radar_tasks_activity
after insert or update on public.radar_tasks
for each row execute function public.radar_after_task();

create or replace function public.radar_bulk_update(p_ids uuid[], p_action text, p_value text)
returns jsonb
language plpgsql
security invoker
set search_path = public
as $$
declare
  v_id uuid;
  v_updated integer := 0;
  v_skipped integer := 0;
  v_ids uuid[];
begin
  if not public.workspace_can('sales', 'edit') then
    raise exception 'app: Sales edit is required.';
  end if;
  select coalesce(array_agg(distinct id), '{}'::uuid[])
    into v_ids
  from unnest(coalesce(p_ids, '{}'::uuid[])) as id;
  if cardinality(v_ids) < 1 or cardinality(v_ids) > 100 then
    raise exception 'app: Choose between 1 and 100 opportunities.';
  end if;
  if p_action = 'owner' then
    if coalesce(btrim(p_value), '') <> '' and p_value !~ '^[0-9a-f-]{36}$' then
      raise exception 'app: Choose a sales colleague.';
    end if;
  elsif p_action = 'team' then
    if p_value !~ '^[0-9a-f-]{36}$' then
      raise exception 'app: Choose a sales colleague.';
    end if;
  elsif p_action = 'outreach' then
    if p_value not in ('not_contacted', 'contacted', 'replied', 'meeting', 'quoted', 'won', 'lost') then
      raise exception 'app: That outreach status is not available.';
    end if;
  elsif p_action = 'reject' then
    if length(btrim(coalesce(p_value, ''))) < 3 or length(btrim(p_value)) > 500 then
      raise exception 'app: Add a reason.';
    end if;
  elsif p_action is distinct from 'archive' then
    raise exception 'app: That action is not available.';
  end if;

  foreach v_id in array v_ids loop
    if not exists (
      select 1 from public.radar_opportunities opportunity
      where opportunity.id = v_id and opportunity.status is distinct from 'pushed_to_hubspot'
    ) then
      v_skipped := v_skipped + 1;
      continue;
    end if;
    if p_action = 'owner' then
      update public.radar_opportunities
      set owner_id = nullif(btrim(coalesce(p_value, '')), '')::uuid
      where id = v_id and status is distinct from 'pushed_to_hubspot';
    elsif p_action = 'outreach' then
      update public.radar_opportunities
      set outreach_status = p_value
      where id = v_id and status is distinct from 'pushed_to_hubspot';
    elsif p_action = 'archive' then
      update public.radar_opportunities
      set archived_at = now(), archived_by = auth.uid()
      where id = v_id and status is distinct from 'pushed_to_hubspot' and archived_at is null;
    elsif p_action = 'reject' then
      update public.radar_opportunities
      set status = 'dismissed', dismiss_reason = btrim(p_value)
      where id = v_id and status is distinct from 'pushed_to_hubspot';
    else
      insert into public.radar_team_members (opportunity_id, profile_id, added_by)
      values (v_id, p_value::uuid, auth.uid())
      on conflict (opportunity_id, profile_id) do nothing;
    end if;
    if found then
      v_updated := v_updated + 1;
    else
      v_skipped := v_skipped + 1;
    end if;
  end loop;
  return jsonb_build_object('updated', v_updated, 'skipped', v_skipped);
end;
$$;

revoke all on function public.radar_bulk_update(uuid[], text, text) from public, anon;
grant execute on function public.radar_bulk_update(uuid[], text, text) to authenticated, service_role;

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
  ) as contact_count
from public.radar_opportunities opportunity
left join public.radar_companies company on company.id = opportunity.company_id
left join public.profiles owner_profile on owner_profile.id = opportunity.owner_id;

comment on view public.radar_opportunity_list is 'One row per opportunity for the sales list. security_invoker so radar_opportunities RLS applies.';

revoke all on function public.radar_guard_opportunity() from public, anon;
revoke all on function public.radar_after_opportunity() from public, anon;
revoke all on function public.radar_guard_team_member() from public, anon;
revoke all on function public.radar_after_team_member() from public, anon;
revoke all on function public.radar_after_task() from public, anon;
grant execute on function public.radar_guard_opportunity() to authenticated, service_role;
grant execute on function public.radar_guard_team_member() to authenticated, service_role;
revoke all on function public.radar_after_opportunity() from authenticated, service_role;
revoke all on function public.radar_after_team_member() from authenticated, service_role;
revoke all on function public.radar_after_task() from authenticated, service_role;

alter table public.radar_companies enable row level security;
alter table public.radar_contacts enable row level security;
alter table public.radar_contact_routes enable row level security;
alter table public.radar_research enable row level security;
alter table public.radar_outreach_drafts enable row level security;
alter table public.radar_sources enable row level security;
alter table public.radar_score_history enable row level security;
alter table public.radar_activity enable row level security;
alter table public.radar_outreach_log enable row level security;
alter table public.radar_team_members enable row level security;
alter table public.radar_tasks enable row level security;
alter table public.radar_saved_views enable row level security;

create policy radar_companies_select on public.radar_companies
for select to authenticated
using ((select public.workspace_can('sales', 'view')));

create policy radar_companies_insert on public.radar_companies
for insert to authenticated
with check ((select public.workspace_is_admin()));

create policy radar_companies_update on public.radar_companies
for update to authenticated
using ((select public.workspace_can('sales', 'edit')))
with check ((select public.workspace_can('sales', 'edit')));

create policy radar_contacts_select on public.radar_contacts
for select to authenticated
using ((select public.workspace_can('sales', 'view')));

create policy radar_contacts_insert on public.radar_contacts
for insert to authenticated
with check (
  (select public.workspace_can('sales', 'edit'))
  and origin = 'manual'
);

create policy radar_contacts_update on public.radar_contacts
for update to authenticated
using ((select public.workspace_can('sales', 'edit')) and origin = 'manual')
with check ((select public.workspace_can('sales', 'edit')) and origin = 'manual');

create policy radar_contacts_delete on public.radar_contacts
for delete to authenticated
using ((select public.workspace_can('sales', 'edit')) and origin = 'manual');

create policy radar_routes_select on public.radar_contact_routes
for select to authenticated
using ((select public.workspace_can('sales', 'view')));

create policy radar_routes_insert on public.radar_contact_routes
for insert to authenticated
with check ((select public.workspace_can('sales', 'edit')) and origin = 'manual');

create policy radar_routes_update on public.radar_contact_routes
for update to authenticated
using ((select public.workspace_can('sales', 'edit')) and origin = 'manual')
with check ((select public.workspace_can('sales', 'edit')) and origin = 'manual');

create policy radar_routes_delete on public.radar_contact_routes
for delete to authenticated
using ((select public.workspace_can('sales', 'edit')) and origin = 'manual');

create policy radar_research_select on public.radar_research
for select to authenticated
using ((select public.workspace_can('sales', 'view')));

create policy radar_research_insert on public.radar_research
for insert to authenticated
with check ((select public.workspace_is_admin()));

create policy radar_research_update on public.radar_research
for update to authenticated
using ((select public.workspace_is_admin()))
with check ((select public.workspace_is_admin()));

create policy radar_research_delete on public.radar_research
for delete to authenticated
using ((select public.workspace_is_admin()));

create policy radar_sources_select on public.radar_sources
for select to authenticated
using ((select public.workspace_can('sales', 'view')));

create policy radar_sources_insert on public.radar_sources
for insert to authenticated
with check ((select public.workspace_is_admin()));

create policy radar_sources_update on public.radar_sources
for update to authenticated
using ((select public.workspace_is_admin()))
with check ((select public.workspace_is_admin()));

create policy radar_sources_delete on public.radar_sources
for delete to authenticated
using ((select public.workspace_is_admin()));

create policy radar_history_select on public.radar_score_history
for select to authenticated
using ((select public.workspace_can('sales', 'view')));

create policy radar_history_write on public.radar_score_history
for insert to authenticated
with check ((select public.workspace_is_admin()));

create policy radar_activity_select on public.radar_activity
for select to authenticated
using ((select public.workspace_can('sales', 'view')));

create policy radar_drafts_select on public.radar_outreach_drafts
for select to authenticated
using ((select public.workspace_can('sales', 'view')));

create policy radar_drafts_insert on public.radar_outreach_drafts
for insert to authenticated
with check ((select public.workspace_can('sales', 'edit')));

create policy radar_drafts_update on public.radar_outreach_drafts
for update to authenticated
using ((select public.workspace_can('sales', 'edit')))
with check ((select public.workspace_can('sales', 'edit')));

create policy radar_drafts_delete on public.radar_outreach_drafts
for delete to authenticated
using ((select public.workspace_can('sales', 'edit')));

create policy radar_outreach_select on public.radar_outreach_log
for select to authenticated
using ((select public.workspace_can('sales', 'view')));

create policy radar_outreach_insert on public.radar_outreach_log
for insert to authenticated
with check (
  (select public.workspace_can('sales', 'edit'))
  and logged_by = (select auth.uid())
);

create policy radar_team_select on public.radar_team_members
for select to authenticated
using ((select public.workspace_can('sales', 'view')));

create policy radar_team_insert on public.radar_team_members
for insert to authenticated
with check ((select public.workspace_can('sales', 'edit')));

create policy radar_team_update on public.radar_team_members
for update to authenticated
using ((select public.workspace_can('sales', 'edit')))
with check ((select public.workspace_can('sales', 'edit')));

create policy radar_team_delete on public.radar_team_members
for delete to authenticated
using ((select public.workspace_can('sales', 'edit')));

create policy radar_tasks_select on public.radar_tasks
for select to authenticated
using ((select public.workspace_can('sales', 'view')));

create policy radar_tasks_insert on public.radar_tasks
for insert to authenticated
with check ((select public.workspace_can('sales', 'edit')));

create policy radar_tasks_update on public.radar_tasks
for update to authenticated
using ((select public.workspace_can('sales', 'edit')))
with check ((select public.workspace_can('sales', 'edit')));

create policy radar_tasks_delete on public.radar_tasks
for delete to authenticated
using ((select public.workspace_can('sales', 'edit')));

create policy radar_views_select on public.radar_saved_views
for select to authenticated
using (
  (select public.workspace_can('sales', 'view'))
  and (owner_id = (select auth.uid()) or shared)
);

create policy radar_views_insert on public.radar_saved_views
for insert to authenticated
with check (
  (select public.workspace_can('sales', 'view'))
  and owner_id = (select auth.uid())
);

create policy radar_views_update on public.radar_saved_views
for update to authenticated
using (
  owner_id = (select auth.uid())
  or (select public.workspace_is_admin())
)
with check (
  owner_id = (select auth.uid())
  or (select public.workspace_is_admin())
);

create policy radar_views_delete on public.radar_saved_views
for delete to authenticated
using (
  owner_id = (select auth.uid())
  or (select public.workspace_is_admin())
);

revoke all on table public.radar_companies from public, anon, authenticated;
revoke all on table public.radar_contacts from public, anon, authenticated;
revoke all on table public.radar_contact_routes from public, anon, authenticated;
revoke all on table public.radar_research from public, anon, authenticated;
revoke all on table public.radar_outreach_drafts from public, anon, authenticated;
revoke all on table public.radar_sources from public, anon, authenticated;
revoke all on table public.radar_score_history from public, anon, authenticated;
revoke all on table public.radar_activity from public, anon, authenticated;
revoke all on table public.radar_outreach_log from public, anon, authenticated;
revoke all on table public.radar_team_members from public, anon, authenticated;
revoke all on table public.radar_tasks from public, anon, authenticated;
revoke all on table public.radar_saved_views from public, anon, authenticated;
revoke all on table public.radar_opportunity_list from public, anon, authenticated;

grant select on table public.radar_companies to authenticated;
grant insert on table public.radar_companies to authenticated;
grant update (website, sector, business_type, customer_type, city, region, country, companies_house_no)
  on table public.radar_companies to authenticated;
grant select, insert, update, delete on table public.radar_contacts to authenticated;
grant select, insert, update, delete on table public.radar_contact_routes to authenticated;
grant select on table public.radar_research to authenticated;
grant insert, update, delete on table public.radar_research to authenticated;
grant select, insert, update, delete on table public.radar_outreach_drafts to authenticated;
grant select on table public.radar_sources to authenticated;
grant insert, update, delete on table public.radar_sources to authenticated;
grant select, insert on table public.radar_score_history to authenticated;
grant select on table public.radar_activity to authenticated;
grant select, insert on table public.radar_outreach_log to authenticated;
grant select, insert, update, delete on table public.radar_team_members to authenticated;
grant select, insert, update, delete on table public.radar_tasks to authenticated;
grant select, insert, update, delete on table public.radar_saved_views to authenticated;
grant select on table public.radar_opportunity_list to authenticated;

grant all on table public.radar_companies to service_role;
grant all on table public.radar_contacts to service_role;
grant all on table public.radar_contact_routes to service_role;
grant all on table public.radar_research to service_role;
grant all on table public.radar_outreach_drafts to service_role;
grant all on table public.radar_sources to service_role;
grant all on table public.radar_score_history to service_role;
grant all on table public.radar_activity to service_role;
grant all on table public.radar_outreach_log to service_role;
grant all on table public.radar_team_members to service_role;
grant all on table public.radar_tasks to service_role;
grant all on table public.radar_saved_views to service_role;
grant select on table public.radar_opportunity_list to service_role;

grant update (
  outreach_status,
  next_follow_up,
  sales_notes,
  last_verified_at,
  last_verified_by,
  needs_reverification,
  archived_at,
  archived_by
) on table public.radar_opportunities to authenticated;
