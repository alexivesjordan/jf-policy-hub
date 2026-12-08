import "server-only";

import { createClient } from "@/lib/supabase/server";

const OPPORTUNITY_COLUMNS = [
  "id",
  "company_id",
  "headline",
  "title",
  "kind",
  "project_status",
  "place",
  "region",
  "postcode",
  "buyer",
  "score",
  "score_version",
  "score_factors",
  "outreach_status",
  "next_follow_up",
  "sales_notes",
  "owner_id",
  "status",
  "dismiss_reason",
  "archived_at",
  "source",
  "url",
  "timing_text",
  "expected_date",
  "est_value_low",
  "est_value_high",
  "value_basis",
  "scope_summary",
  "description",
  "discovered_at",
  "deadline",
  "facility_types",
  "last_verified_at",
  "needs_reverification",
  "hubspot_deal_url",
].join(", ");

export type ScoreFactor = { key: string; label: string; points: number; reason: string };

export type OpportunityDetail = {
  id: string;
  companyId: string | null;
  companyName: string | null;
  headline: string;
  title: string;
  kind: string;
  projectStatus: string;
  place: string | null;
  region: string | null;
  postcode: string | null;
  buyer: string;
  score: number;
  scoreVersion: string;
  factors: ScoreFactor[];
  outreachStatus: string;
  nextFollowUp: string | null;
  salesNotes: string;
  ownerId: string | null;
  status: string;
  dismissReason: string | null;
  archivedAt: string | null;
  source: string;
  url: string | null;
  timingText: string | null;
  expectedDate: string | null;
  estValueLow: number | null;
  estValueHigh: number | null;
  valueBasis: string | null;
  scopeSummary: string | null;
  description: string | null;
  discoveredAt: string | null;
  deadline: string | null;
  facilities: string[];
  lastVerifiedAt: string | null;
  needsReverification: boolean;
  hubspotDealUrl: string | null;
  history: { id: string; score: number; version: string; scoredAt: string }[];
  activity: { id: string; category: string; summary: string; createdAt: string; actor: string | null }[];
  tasks: { id: string; title: string; dueOn: string | null; completedAt: string | null; assignee: string | null }[];
  team: { id: string; name: string }[];
};

type Row = Record<string, unknown>;

export async function loadOpportunityDetail(id: string): Promise<OpportunityDetail | null> {
  const supabase = await createClient();
  const loaded = await supabase.from("radar_opportunities").select(OPPORTUNITY_COLUMNS).eq("id", id).maybeSingle();
  if (loaded.error || !loaded.data) return null;
  const row = loaded.data as unknown as Row;
  const companyId = text(row.company_id);
  const [company, history, activity, tasks, team] = await Promise.all([
    companyId
      ? supabase.from("radar_companies").select("id, name").eq("id", companyId).maybeSingle()
      : Promise.resolve({ data: null, error: null }),
    supabase.from("radar_score_history").select("id, score, version, scored_at").eq("opportunity_id", id),
    supabase.from("radar_activity").select("id, category, summary, created_at, actor_id").eq("opportunity_id", id),
    supabase.from("radar_tasks").select("id, title, due_on, completed_at, assignee_id").eq("opportunity_id", id),
    supabase.from("radar_team_members").select("profile_id").eq("opportunity_id", id),
  ]);
  const actorIds = [
    ...((activity.data ?? []) as Row[]).map((item) => text(item.actor_id)),
    ...((tasks.data ?? []) as Row[]).map((item) => text(item.assignee_id)),
    ...((team.data ?? []) as Row[]).map((item) => text(item.profile_id)),
  ].filter((item): item is string => Boolean(item));
  const names = await profileNames(supabase, actorIds);
  const companyRow = (company.data ?? null) as unknown as Row | null;
  return {
    id: text(row.id) ?? id,
    companyId,
    companyName: text(companyRow?.name) || text(row.buyer),
    headline: text(row.headline) || text(row.title) || "Opportunity",
    title: text(row.title) || "",
    kind: text(row.kind) || "tender",
    projectStatus: text(row.project_status) || "unknown",
    place: text(row.place),
    region: text(row.region),
    postcode: text(row.postcode),
    buyer: text(row.buyer) || "",
    score: Number(row.score ?? 0),
    scoreVersion: text(row.score_version) || "rules-v1",
    factors: factors(row.score_factors),
    outreachStatus: text(row.outreach_status) || "not_contacted",
    nextFollowUp: text(row.next_follow_up),
    salesNotes: text(row.sales_notes) || "",
    ownerId: text(row.owner_id),
    status: text(row.status) || "new",
    dismissReason: text(row.dismiss_reason),
    archivedAt: text(row.archived_at),
    source: text(row.source) || "",
    url: text(row.url),
    timingText: text(row.timing_text),
    expectedDate: text(row.expected_date),
    estValueLow: numberOrNull(row.est_value_low),
    estValueHigh: numberOrNull(row.est_value_high),
    valueBasis: text(row.value_basis),
    scopeSummary: text(row.scope_summary),
    description: text(row.description),
    discoveredAt: text(row.discovered_at),
    deadline: text(row.deadline),
    facilities: Array.isArray(row.facility_types) ? row.facility_types.map((item) => String(item)) : [],
    lastVerifiedAt: text(row.last_verified_at),
    needsReverification: row.needs_reverification === true,
    hubspotDealUrl: text(row.hubspot_deal_url),
    history: ((history.data ?? []) as Row[])
      .map((item) => ({
        id: text(item.id) || "",
        score: Number(item.score ?? 0),
        version: text(item.version) || "",
        scoredAt: text(item.scored_at) || "",
      }))
      .sort((a, b) => b.scoredAt.localeCompare(a.scoredAt)),
    activity: ((activity.data ?? []) as Row[])
      .map((item) => ({
        id: text(item.id) || "",
        category: text(item.category) || "",
        summary: text(item.summary) || "",
        createdAt: text(item.created_at) || "",
        actor: names.get(text(item.actor_id) || "") ?? null,
      }))
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
    tasks: ((tasks.data ?? []) as Row[])
      .map((item) => ({
        id: text(item.id) || "",
        title: text(item.title) || "",
        dueOn: text(item.due_on),
        completedAt: text(item.completed_at),
        assignee: names.get(text(item.assignee_id) || "") ?? null,
      }))
      .sort((a, b) => Number(Boolean(a.completedAt)) - Number(Boolean(b.completedAt)) || String(a.dueOn ?? "9999").localeCompare(String(b.dueOn ?? "9999"))),
    team: ((team.data ?? []) as Row[]).flatMap((item) => {
      const profileId = text(item.profile_id);
      if (!profileId) return [];
      return [{ id: profileId, name: names.get(profileId) || "Colleague" }];
    }),
  };
}

async function profileNames(supabase: Awaited<ReturnType<typeof createClient>>, ids: string[]) {
  const unique = [...new Set(ids)];
  const names = new Map<string, string>();
  if (!unique.length) return names;
  const { data } = await supabase.from("profiles").select("id, full_name").in("id", unique);
  for (const row of (data ?? []) as Row[]) {
    const id = text(row.id);
    if (id && unique.includes(id)) names.set(id, text(row.full_name) || "Colleague");
  }
  return names;
}

function factors(value: unknown): ScoreFactor[] {
  if (!Array.isArray(value)) return [];
  return value.flatMap((item) => {
    if (!item || typeof item !== "object") return [];
    const row = item as Row;
    const label = text(row.label) || text(row.reason) || "Factor";
    return [{
      key: text(row.key) || label,
      label,
      points: Number(row.points ?? 0),
      reason: text(row.reason) || "",
    }];
  });
}

function text(value: unknown) {
  return typeof value === "string" && value.trim() ? value : null;
}

function numberOrNull(value: unknown) {
  if (value == null || value === "") return null;
  const number = Number(value);
  return Number.isFinite(number) ? number : null;
}
