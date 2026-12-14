import "server-only";

import { LIST_VIEWS, applyListQuery, defaultListQuery, parseListQuery, viewQuery, type ListQuery, type ListRow } from "@/features/radar/list-params";
import { isFixtureMode } from "@/lib/env";
import { createClient } from "@/lib/supabase/server";

const SELECT = "id, company_name, headline, title, kind, place, region, score, priority, priority_rank, est_value_low, est_value_high, project_status, project_status_rank, timing_text, expected_date, outreach_status, outreach_rank, owner_id, owner_name, discovered_at, next_follow_up, status, archived_at, source, contact_count, search_text, postcode, buyer, lpa, screen_status, screen_reason, screen_category, screen_fit_score, screen_override, pre_market";

export async function loadOpportunityList(query: ListQuery, userId: string) {
  const resolved = resolveMe(query, userId);
  const supabase = await createClient();
  if (isFixtureMode()) {
    const { data, error } = await supabase.from("radar_opportunity_list").select(SELECT);
    if (error) return { error: "The opportunities could not be loaded.", rows: [] as ListRow[], total: 0, page: 1, pages: 1 };
    const applied = applyListQuery((data ?? []) as ListRow[], resolved);
    return { error: null, ...applied };
  }
  let request = supabase.from("radar_opportunity_list").select(SELECT, { count: "exact" });
  request = applySql(request, resolved);
  const from = (resolved.page - 1) * resolved.size;
  const { data, error, count } = await request.range(from, from + resolved.size - 1);
  if (error) return { error: "The opportunities could not be loaded.", rows: [] as ListRow[], total: 0, page: 1, pages: 1 };
  const total = count ?? 0;
  const pages = Math.max(1, Math.ceil(total / resolved.size));
  if (resolved.page > pages && total > 0) {
    return loadOpportunityList({ ...query, page: pages }, userId);
  }
  return { error: null, rows: await withSites((data ?? []) as ListRow[]), total, page: Math.min(resolved.page, pages), pages };
}

async function withSites(rows: ListRow[]) {
  if (isFixtureMode() || rows.length === 0) return rows;
  const supabase = await createClient();
  const { data } = await supabase.from("radar_opportunities").select("id, site_address, applicant").in("id", rows.map((row) => row.id));
  const extra = new Map<string, { site_address?: string | null; applicant?: string | null }>();
  for (const item of data ?? []) {
    if (!item || typeof item !== "object") continue;
    const row = item as { id?: string; site_address?: string | null; applicant?: string | null };
    if (row.id) extra.set(row.id, row);
  }
  return rows.map((row) => {
    const site = extra.get(row.id);
    return {
      ...row,
      site_address: site?.site_address ?? row.site_address ?? null,
      applicant: site?.applicant ?? row.applicant ?? null,
    };
  });
}

function resolveMe(query: ListQuery, userId: string): ListQuery {
  return { ...query, owner: query.owner.map((owner) => (owner === "me" ? userId : owner)) };
}

type Filterable = {
  eq: (column: string, value: unknown) => Filterable;
  in: (column: string, values: unknown[]) => Filterable;
  gte: (column: string, value: unknown) => Filterable;
  lte: (column: string, value: unknown) => Filterable;
  is: (column: string, value: null) => Filterable;
  not: (column: string, operator: string, value: null) => Filterable;
  or: (filters: string) => Filterable;
  order: (column: string, options: { ascending: boolean; nullsFirst: boolean }) => Filterable;
  range: (from: number, to: number) => PromiseLike<{ data: unknown; error: { message: string } | null; count: number | null }>;
};

function applySql<T>(request: T, query: ListQuery): T {
  let next = request as unknown as Filterable;
  if (query.pipeline === "open") {
    next = next.is("archived_at", null).or("status.eq.new,status.eq.worth_pursuing");
  } else if (query.pipeline === "converted") next = next.eq("status", "pushed_to_hubspot");
  else if (query.pipeline === "rejected") next = next.eq("status", "dismissed");
  else next = next.not("archived_at", "is", null);
  if (query.q) {
    const safe = query.q.replace(/[%_,]/g, " ").trim();
    if (safe) next = next.or(`search_text.ilike.%${safe}%,company_name.ilike.%${safe}%`);
  }
  if (query.kind.length) next = next.in("kind", query.kind);
  if (query.projectStatus.length) next = next.in("project_status", query.projectStatus);
  if (query.priority.length) next = next.in("priority", query.priority);
  if (query.scoreMin != null) next = next.gte("score", query.scoreMin);
  if (query.scoreMax != null) next = next.lte("score", query.scoreMax);
  if (query.outreach.length) next = next.in("outreach_status", query.outreach);
  const owners = query.owner.filter((owner) => owner !== "unassigned");
  if (query.owner.includes("unassigned") && owners.length) {
    next = next.or(`owner_id.is.null,owner_id.in.(${owners.join(",")})`);
  } else if (query.owner.includes("unassigned")) next = next.is("owner_id", null);
  else if (owners.length) next = next.in("owner_id", owners);
  if (query.contacts === "has") next = next.gte("contact_count", 1);
  if (query.contacts === "none") next = next.eq("contact_count", 0);
  if (query.region.length) next = next.in("region", query.region);
  if (query.source.length) next = next.in("source", query.source);
  if (query.discovered) {
    const cutoff = new Date(Date.now() - Number(query.discovered) * 86_400_000).toISOString();
    next = next.gte("discovered_at", cutoff);
  }
  if (query.discoveredFrom) next = next.gte("discovered_at", query.discoveredFrom);
  if (query.discoveredTo) next = next.lte("discovered_at", `${query.discoveredTo}T23:59:59.999Z`);
  if (query.immediate) {
    const limit = new Date(Date.now() + 90 * 86_400_000).toISOString().slice(0, 10);
    next = next.lte("expected_date", limit).gte("expected_date", new Date().toISOString().slice(0, 10));
  }
  if (query.screen === "rejected") next = next.eq("screen_hidden", true);
  else if (query.pipeline === "open") next = next.eq("screen_hidden", false);
  return next
    .order(query.sort, { ascending: query.dir === "asc", nullsFirst: false })
    .order("discovered_at", { ascending: false, nullsFirst: false })
    .order("id", { ascending: true, nullsFirst: false }) as unknown as T;
}

export async function loadViewCounts(userId: string) {
  const supabase = await createClient();
  const { data } = await supabase.from("radar_opportunity_list").select(SELECT).limit(2000);
  const rows = (data ?? []) as ListRow[];
  const counts: Record<string, number> = {};
  for (const view of LIST_VIEWS) {
    const query = resolveMe(viewQuery(view.id, defaultListQuery()), userId);
    counts[view.id] = applyListQuery(rows, query).total;
  }
  return counts;
}

export { parseListQuery };
