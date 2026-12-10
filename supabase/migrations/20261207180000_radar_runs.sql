-- Radar ingest runs. Helpers are not required. Does not edit earlier migrations.

create table public.radar_runs (
  id uuid primary key default gen_random_uuid(),
  started_at timestamptz not null default now(),
  finished_at timestamptz,
  source text not null check (source in ('find-a-tender', 'contracts-finder', 'planit')),
  read integer not null default 0 check (read >= 0),
  inserted integer not null default 0 check (inserted >= 0),
  updated integer not null default 0 check (updated >= 0),
  skipped integer not null default 0 check (skipped >= 0),
  truncated boolean not null default false,
  error_text text
);

comment on table public.radar_runs is 'One row per source per ingest. Truncation is recorded. A failed fetch keeps its error text.';

create index radar_runs_source_idx on public.radar_runs (source, finished_at desc);

alter table public.radar_runs enable row level security;

create policy radar_runs_select on public.radar_runs
for select to authenticated
using ((select public.workspace_can('sales', 'view')));

revoke all on table public.radar_runs from public, anon, authenticated;
grant select on table public.radar_runs to authenticated;
grant all on table public.radar_runs to service_role;

update public.radar_settings
set
  exclusions = array(select distinct word from unnest(array_remove(exclusions, 'flooring')) as word where btrim(word) <> ''),
  cpv_codes = array(select distinct code from unnest(cpv_codes || array['374', '51121000', '452122', '45212']) as code)
where id
  and public.radar_cpv_ok(cpv_codes || array['374', '51121000', '452122', '45212'])
  and public.radar_exclusions_ok(array_remove(exclusions, 'flooring'));

update public.radar_settings
set keywords = array(
  select distinct keyword
  from unnest(keywords || array[
    'fitness centre', 'fitness center', 'health club', 'padel', 'hyrox', 'crossfit',
    'boxing', 'climbing', 'bouldering', 'pilates', 'class 11'
  ]) as keyword
)
where id
  and public.radar_keywords_ok(array(
    select distinct keyword
    from unnest(keywords || array[
      'fitness centre', 'fitness center', 'health club', 'padel', 'hyrox', 'crossfit',
      'boxing', 'climbing', 'bouldering', 'pilates', 'class 11'
    ]) as keyword
  ));
