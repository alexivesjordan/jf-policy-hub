-- Tender register and bid library. Additive. Do not apply to production.

create or replace function public.tender_guard()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  new.name := btrim(new.name);
  if new.name = '' or char_length(new.name) > 300 then
    raise exception 'app: Name is required.';
  end if;
  new.buyer := btrim(coalesce(new.buyer, ''));
  if char_length(new.buyer) > 250 then
    raise exception 'app: Buyer is too long.';
  end if;
  if new.outcome_notes is not null then
    new.outcome_notes := nullif(btrim(new.outcome_notes), '');
  end if;
  if new.outcome_notes is not null and char_length(new.outcome_notes) > 4000 then
    raise exception 'app: Outcome notes are too long.';
  end if;
  if new.source_url is not null then
    new.source_url := nullif(btrim(new.source_url), '');
  end if;
  if new.source_url is not null and new.source_url !~ '^https://' then
    raise exception 'app: The source link must start with https://.';
  end if;
  if new.source_url is not null and char_length(new.source_url) > 500 then
    raise exception 'app: The source link is too long.';
  end if;
  if new.source_kind = 'portal' and new.source_url is null then
    raise exception 'app: A portal source needs an https link.';
  end if;
  if tg_op = 'INSERT' and new.source_kind = 'radar' and new.radar_opportunity_id is null then
    raise exception 'app: A Radar tender needs the notice it came from.';
  end if;
  if new.radar_opportunity_id is not null and new.source_kind is distinct from 'radar' then
    raise exception 'app: Only a Radar tender can link to a notice.';
  end if;
  if new.potential_value is not null and (new.potential_value < 0 or new.potential_value > 999999999999) then
    raise exception 'app: Check the potential value.';
  end if;
  if new.radar_opportunity_id is not null
    and (tg_op = 'INSERT' or new.radar_opportunity_id is distinct from old.radar_opportunity_id)
    and not exists (
      select 1
      from public.radar_opportunities opportunity
      where opportunity.id = new.radar_opportunity_id
        and opportunity.opportunity_type = 'tender'
        and opportunity.kind = 'tender'
    )
  then
    raise exception 'app: Only a tender notice can be tracked.';
  end if;
  if new.assignee_id is not null
    and (tg_op = 'INSERT' or new.assignee_id is distinct from old.assignee_id)
    and public.workspace_level(new.assignee_id, 'sales') not in ('view', 'edit', 'admin')
  then
    raise exception 'app: Choose a sales colleague.';
  end if;
  if tg_op = 'INSERT' and new.created_by is null then
    new.created_by := auth.uid();
  end if;
  if tg_op = 'UPDATE' then
    new.created_by := old.created_by;
    new.created_at := old.created_at;
  end if;
  return new;
end;
$$;

create or replace function public.bid_library_guard()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if tg_op = 'DELETE' then
    if old.seed_key is not null then
      raise exception 'app: This starter document stays in the library.';
    end if;
    return old;
  end if;

  new.title := btrim(new.title);
  if new.title = '' or char_length(new.title) > 200 then
    raise exception 'app: Title is required.';
  end if;
  if new.notes is not null then
    new.notes := nullif(btrim(new.notes), '');
  end if;
  if new.notes is not null and char_length(new.notes) > 4000 then
    raise exception 'app: Notes are too long.';
  end if;
  if new.link_url is not null then
    new.link_url := nullif(btrim(new.link_url), '');
  end if;
  if new.link_url is not null and (new.link_url !~ '^https://' or char_length(new.link_url) > 500) then
    raise exception 'app: The link must start with https://.';
  end if;
  if new.storage_path is not null and new.storage_path !~ '^[0-9a-f-]{36}/[A-Za-z0-9._-]{1,180}$' then
    raise exception 'app: That file could not be stored.';
  end if;
  if new.file_name is not null and char_length(btrim(new.file_name)) > 180 then
    raise exception 'app: The file name is too long.';
  end if;
  if new.owner_id is not null
    and (tg_op = 'INSERT' or new.owner_id is distinct from old.owner_id)
    and public.workspace_level(new.owner_id, 'sales') not in ('view', 'edit', 'admin')
  then
    raise exception 'app: Choose a sales colleague.';
  end if;
  if tg_op = 'UPDATE' and old.seed_key is not null then
    if new.seed_key is distinct from old.seed_key or new.group_key is distinct from old.group_key then
      raise exception 'app: That document stays in its group.';
    end if;
    new.policy_match := old.policy_match;
  end if;
  if new.seed_key is null then
    new.policy_match := null;
  end if;
  if tg_op = 'INSERT' and new.created_by is null then
    new.created_by := auth.uid();
  end if;
  if tg_op = 'UPDATE' then
    new.created_by := old.created_by;
    new.created_at := old.created_at;
  end if;
  return new;
end;
$$;

create table public.tenders (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  buyer text not null default '',
  stage text not null default 'to_qualify'
    check (stage in ('to_qualify', 'to_bid', 'bid_submitted', 'no_bid', 'won', 'lost')),
  assignee_id uuid references public.profiles (id) on delete set null,
  potential_value numeric(14, 2),
  currency text not null default 'GBP' check (currency ~ '^[A-Z]{3}$'),
  submission_deadline date,
  clarification_deadline date,
  award_date date,
  contract_start date,
  contract_end date,
  source_kind text not null default 'manual' check (source_kind in ('manual', 'radar', 'portal')),
  source_url text,
  radar_opportunity_id uuid references public.radar_opportunities (id) on delete set null,
  outcome_notes text,
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint tenders_dates check (
    (submission_deadline is null or submission_deadline between date '1990-01-01' and date '2100-12-31')
    and (clarification_deadline is null or clarification_deadline between date '1990-01-01' and date '2100-12-31')
    and (award_date is null or award_date between date '1990-01-01' and date '2100-12-31')
    and (contract_start is null or contract_start between date '1990-01-01' and date '2100-12-31')
    and (contract_end is null or contract_end between date '1990-01-01' and date '2100-12-31')
  )
);

create table public.tender_reminders (
  id uuid primary key default gen_random_uuid(),
  tender_id uuid not null references public.tenders (id) on delete cascade,
  kind text not null check (kind in ('deadline_7', 'deadline_2')),
  notified_user_id uuid not null references public.profiles (id) on delete cascade,
  created_at timestamptz not null default now(),
  constraint tender_reminders_once unique (tender_id, kind)
);

create table public.bid_library_items (
  id uuid primary key default gen_random_uuid(),
  group_key text not null check (group_key in (
    'policies', 'credentials', 'subcontractors', 'finance', 'references', 'compliance', 'social-value'
  )),
  title text not null,
  owner_id uuid references public.profiles (id) on delete set null,
  status text not null default 'missing' check (status in ('missing', 'draft', 'current')),
  review_date date,
  expiry_date date,
  storage_path text,
  file_name text,
  link_url text,
  notes text,
  policy_match text check (policy_match is null or policy_match in (
    'health-safety', 'data-protection', 'complaints', 'business-continuity', 'environment'
  )),
  seed_key text,
  sort_order integer not null default 0,
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint bid_library_seed_key unique (seed_key),
  constraint bid_library_dates check (
    (review_date is null or review_date between date '1990-01-01' and date '2100-12-31')
    and (expiry_date is null or expiry_date between date '1990-01-01' and date '2100-12-31')
  )
);

create table public.tender_library_links (
  tender_id uuid not null references public.tenders (id) on delete cascade,
  library_item_id uuid not null references public.bid_library_items (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (tender_id, library_item_id)
);

comment on table public.tenders is 'Sales tender register. Reminders stay in Pulse. HubSpot is not written.';
comment on table public.tender_reminders is 'In-app submission reminders already sent to the assignee. No email.';
comment on table public.bid_library_items is 'Reusable bid documents. Expiring is derived in the app within 30 days of expiry.';
comment on table public.tender_library_links is 'Library items a tender used.';

create unique index tenders_radar_once on public.tenders (radar_opportunity_id) where radar_opportunity_id is not null;
create index tenders_assignee_idx on public.tenders (assignee_id);
create index tenders_created_by_idx on public.tenders (created_by);
create index tenders_updated_idx on public.tenders (updated_at desc);
create index tenders_stage_idx on public.tenders (stage);
create index tenders_deadline_open_idx on public.tenders (submission_deadline)
  where submission_deadline is not null and stage in ('to_qualify', 'to_bid', 'bid_submitted');
create index tenders_search_trgm on public.tenders using gin ((name || ' ' || buyer) gin_trgm_ops);

create index tender_reminders_user_idx on public.tender_reminders (notified_user_id);
create index bid_library_owner_idx on public.bid_library_items (owner_id);
create index bid_library_created_by_idx on public.bid_library_items (created_by);
create index bid_library_group_idx on public.bid_library_items (group_key, sort_order);
create index tender_library_links_item_idx on public.tender_library_links (library_item_id);

create trigger tender_guard
before insert or update on public.tenders
for each row execute function public.tender_guard();

create trigger tenders_touch
before update on public.tenders
for each row execute function public.touch_updated_at();

create trigger bid_library_guard
before insert or update or delete on public.bid_library_items
for each row execute function public.bid_library_guard();

create trigger bid_library_touch
before update on public.bid_library_items
for each row execute function public.touch_updated_at();

alter table public.tenders enable row level security;
alter table public.tender_reminders enable row level security;
alter table public.bid_library_items enable row level security;
alter table public.tender_library_links enable row level security;

create policy tenders_select on public.tenders
for select to authenticated
using ((select public.workspace_can('sales', 'view')));

create policy tenders_insert on public.tenders
for insert to authenticated
with check ((select public.workspace_can('sales', 'edit')));

create policy tenders_update on public.tenders
for update to authenticated
using ((select public.workspace_can('sales', 'edit')))
with check ((select public.workspace_can('sales', 'edit')));

create policy tenders_delete on public.tenders
for delete to authenticated
using ((select public.workspace_can('sales', 'edit')));

create policy tender_reminders_select on public.tender_reminders
for select to authenticated
using (
  (select public.workspace_can('sales', 'view'))
  and notified_user_id = (select auth.uid())
);

create policy bid_library_select on public.bid_library_items
for select to authenticated
using ((select public.workspace_can('sales', 'view')));

create policy bid_library_insert on public.bid_library_items
for insert to authenticated
with check ((select public.workspace_can('sales', 'edit')));

create policy bid_library_update on public.bid_library_items
for update to authenticated
using ((select public.workspace_can('sales', 'edit')))
with check ((select public.workspace_can('sales', 'edit')));

create policy bid_library_delete on public.bid_library_items
for delete to authenticated
using ((select public.workspace_can('sales', 'edit')));

create policy tender_library_select on public.tender_library_links
for select to authenticated
using ((select public.workspace_can('sales', 'view')));

create policy tender_library_insert on public.tender_library_links
for insert to authenticated
with check ((select public.workspace_can('sales', 'edit')));

create policy tender_library_delete on public.tender_library_links
for delete to authenticated
using ((select public.workspace_can('sales', 'edit')));

revoke all on table public.tenders from public, anon, authenticated;
revoke all on table public.tender_reminders from public, anon, authenticated;
revoke all on table public.bid_library_items from public, anon, authenticated;
revoke all on table public.tender_library_links from public, anon, authenticated;

grant select, insert, update, delete on table public.tenders to authenticated;
grant select on table public.tender_reminders to authenticated;
grant select, insert, update, delete on table public.bid_library_items to authenticated;
grant select, insert, delete on table public.tender_library_links to authenticated;

grant all on table public.tenders to service_role;
grant all on table public.tender_reminders to service_role;
grant all on table public.bid_library_items to service_role;
grant all on table public.tender_library_links to service_role;

revoke all on function public.tender_guard() from public, anon;
revoke all on function public.bid_library_guard() from public, anon;
grant execute on function public.tender_guard() to authenticated, service_role;
grant execute on function public.bid_library_guard() to authenticated, service_role;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'bid-library',
  'bid-library',
  false,
  20971520,
  array[
    'application/pdf',
    'application/msword',
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    'application/vnd.ms-excel',
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    'image/png',
    'image/jpeg',
    'text/plain'
  ]
)
on conflict (id) do update
set public = false,
    file_size_limit = excluded.file_size_limit,
    allowed_mime_types = excluded.allowed_mime_types;

create policy bid_library_objects_read
on storage.objects for select to authenticated
using (
  bucket_id = 'bid-library'
  and (select public.workspace_can('sales', 'view'))
);

create policy bid_library_objects_insert
on storage.objects for insert to authenticated
with check (
  bucket_id = 'bid-library'
  and (select public.workspace_can('sales', 'edit'))
  and name ~ '^[0-9a-f-]{36}/[A-Za-z0-9._-]{1,180}$'
);

create policy bid_library_objects_update
on storage.objects for update to authenticated
using (
  bucket_id = 'bid-library'
  and (select public.workspace_can('sales', 'edit'))
)
with check (
  bucket_id = 'bid-library'
  and (select public.workspace_can('sales', 'edit'))
  and name ~ '^[0-9a-f-]{36}/[A-Za-z0-9._-]{1,180}$'
);

create policy bid_library_objects_delete
on storage.objects for delete to authenticated
using (
  bucket_id = 'bid-library'
  and (select public.workspace_can('sales', 'edit'))
);

insert into public.bid_library_items (group_key, title, status, policy_match, seed_key, sort_order)
values
  ('policies', 'Health & Safety', 'missing', 'health-safety', 'policy-health-safety', 10),
  ('policies', 'Data Protection', 'missing', 'data-protection', 'policy-data-protection', 20),
  ('policies', 'Complaints', 'missing', 'complaints', 'policy-complaints', 30),
  ('policies', 'Business Continuity', 'missing', 'business-continuity', 'policy-business-continuity', 40),
  ('policies', 'Environment', 'missing', 'environment', 'policy-environment', 50),
  ('credentials', 'Employer''s liability insurance', 'missing', null, 'credential-el', 10),
  ('credentials', 'Public liability insurance', 'missing', null, 'credential-pl', 20),
  ('credentials', 'Product liability insurance', 'missing', null, 'credential-product', 30),
  ('credentials', 'Professional indemnity insurance', 'missing', null, 'credential-pi', 40),
  ('credentials', 'Central Digital Platform share code', 'missing', null, 'credential-cdp', 50),
  ('credentials', 'Social Value Portal login reference', 'missing', null, 'credential-svp', 60),
  ('credentials', 'Letterhead', 'missing', null, 'credential-letterhead', 70),
  ('credentials', 'Authorised signatory', 'missing', null, 'credential-signatory', 80),
  ('subcontractors', 'Subcontractor appointment records', 'missing', null, 'subcontractor-pack', 10),
  ('finance', 'Finance partner terms', 'missing', null, 'finance-terms', 10),
  ('finance', 'Example lease quote', 'missing', null, 'finance-lease-quote', 20),
  ('references', 'Reference contract 1', 'missing', null, 'reference-1', 10),
  ('references', 'Reference contract 2', 'missing', null, 'reference-2', 20),
  ('references', 'Reference contract 3', 'missing', null, 'reference-3', 30),
  ('compliance', 'Specification sheets', 'missing', null, 'compliance-specs', 10),
  ('compliance', 'CE / UKCA marking', 'missing', null, 'compliance-marking', 20),
  ('compliance', 'ISO and quality certificates', 'missing', null, 'compliance-iso', 30),
  ('compliance', 'Sustainability data', 'missing', null, 'compliance-sustainability', 40),
  ('compliance', 'Warranty, SLA and maintenance terms', 'missing', null, 'compliance-warranty', 50),
  ('social-value', 'Added value examples', 'missing', null, 'social-added-value', 10),
  ('social-value', 'Social value commitments', 'missing', null, 'social-commitments', 20);

alter table public.notifications drop constraint if exists notifications_kind_check;
alter table public.notifications
  add constraint notifications_kind_check
  check (kind in ('proposal', 'auto_applied', 'decision', 'hr', 'radar', 'tender'));
