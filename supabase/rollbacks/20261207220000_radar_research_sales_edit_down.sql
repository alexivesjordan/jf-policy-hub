-- Restores admin-only insert and update on radar_research.
-- Forward: supabase/migrations/20261207220000_radar_research_sales_edit.sql

drop policy if exists radar_research_insert on public.radar_research;
drop policy if exists radar_research_update on public.radar_research;

create policy radar_research_insert on public.radar_research
for insert to authenticated
with check ((select public.workspace_is_admin()));

create policy radar_research_update on public.radar_research
for update to authenticated
using ((select public.workspace_is_admin()))
with check ((select public.workspace_is_admin()));
