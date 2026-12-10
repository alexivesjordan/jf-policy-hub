-- Sales editors can write the research note on an opportunity.
-- Source rows stay admin-only. Delete of a research note stays admin-only.
-- Does not edit earlier migrations.
-- Rollback: supabase/rollbacks/20261207220000_radar_research_sales_edit_down.sql

drop policy if exists radar_research_insert on public.radar_research;
drop policy if exists radar_research_update on public.radar_research;

create policy radar_research_insert on public.radar_research
for insert to authenticated
with check ((select public.workspace_can('sales', 'edit')));

create policy radar_research_update on public.radar_research
for update to authenticated
using ((select public.workspace_can('sales', 'edit')))
with check ((select public.workspace_can('sales', 'edit')));
