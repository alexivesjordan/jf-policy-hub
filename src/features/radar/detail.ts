import "server-only";

import { factorsMatchScore } from "@/features/radar/copy";
import { DEFAULT_RADAR_SETTINGS } from "@/features/radar/defaults";
import { scoreOpportunity } from "@/features/radar/scoring";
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
  "lpa",
  "applicant",
  "site_address",
  "contact_name",
  "contact_email",
  "contact_phone",
  "value_amount",
  "cpv_codes",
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
  "screen_status",
  "screen_relevant",
  "screen_fit_score",
  "screen_category",
  "screen_reason",
  "screen_model",
  "screened_at",
  "screen_override",
  "pre_market",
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
  lpa: string | null;
  applicant: string | null;
  siteAddress: string | null;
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
  screenStatus: string;
  screenFitScore: number | null;
  screenCategory: string | null;
  screenReason: string | null;
  screenModel: string | null;
  screenedAt: string | null;
  screenOverride: string | null;
  preMarket: boolean;
  history: { id: string; score: number; version: string; scoredAt: string }[];
  activity: { id: string; category: string; summary: string; createdAt: string; actor: string | null }[];
  tasks: { id: string; title: string; dueOn: string | null; completedAt: string | null; assignee: string | null }[];
  team: { id: string; name: string }[];
  company: CompanyRecord | null;
  contacts: ContactRecord[];
  routes: RouteRecord[];
  research: ResearchRecord | null;
  sources: SourceRecord[];
  draft: { subject: string; body: string } | null;
  outreachLog: OutreachRecord[];
};

export type CompanyRecord = {
  id: string;
  name: string;
  website: string;
  sector: string;
  businessType: string;
  customerType: string;
  city: string;
  region: string;
  country: string;
};

export type ContactRecord = {
  id: string;
  name: string;
  role: string;
  email: string;
  phone: string;
  linkedinUrl: string;
  sourceUrl: string;
  verification: string;
  decisionMaker: boolean;
  origin: string;
};

export type RouteRecord = {
  id: string;
  kind: string;
  value: string;
  note: string;
  origin: string;
};

export type ResearchRecord = {
  summary: string;
  buyingSignal: string;
  nextAction: string;
  messagingAngle: string;
  personalisationHook: string;
  equipmentVerified: string[];
  equipmentInferred: string[];
  productFit: string[];
  objections: string;
  incumbentSupplier: string;
  evidenceQuote: string;
  researchNotes: string;
};

export type SourceRecord = { id: string; url: string; title: string; kind: string };
export type OutreachRecord = { id: string; channel: string; subject: string; body: string; loggedAt: string };

type Row = Record<string, unknown>;

export async function loadOpportunityDetail(id: string): Promise<OpportunityDetail | null> {
  const supabase = await createClient();
  const loaded = await supabase.from("radar_opportunities").select(OPPORTUNITY_COLUMNS).eq("id", id).maybeSingle();
  if (loaded.error || !loaded.data) return null;
  const row = loaded.data as unknown as Row;
  const companyId = text(row.company_id);
  const [company, history, activity, tasks, team, contactsOnOpportunity, contactsOnCompany, routes, research, sources, draft, outreachLog] = await Promise.all([
    companyId
      ? supabase.from("radar_companies").select("id, name, website, sector, business_type, customer_type, city, region, country").eq("id", companyId).maybeSingle()
      : Promise.resolve({ data: null, error: null }),
    supabase.from("radar_score_history").select("id, score, version, scored_at").eq("opportunity_id", id),
    supabase.from("radar_activity").select("id, category, summary, created_at, actor_id").eq("opportunity_id", id),
    supabase.from("radar_tasks").select("id, title, due_on, completed_at, assignee_id").eq("opportunity_id", id),
    supabase.from("radar_team_members").select("profile_id").eq("opportunity_id", id),
    supabase.from("radar_contacts").select("id, name, role, email, phone, linkedin_url, source_url, verification, is_decision_maker, origin, opportunity_id, company_id").eq("opportunity_id", id),
    companyId
      ? supabase.from("radar_contacts").select("id, name, role, email, phone, linkedin_url, source_url, verification, is_decision_maker, origin, opportunity_id, company_id").eq("company_id", companyId)
      : Promise.resolve({ data: [], error: null }),
    companyId
      ? supabase.from("radar_contact_routes").select("id, kind, value, note, origin, company_id").eq("company_id", companyId)
      : Promise.resolve({ data: [], error: null }),
    supabase.from("radar_research").select("summary, buying_signal, next_action, messaging_angle, personalisation_hook, equipment_verified, equipment_inferred, product_fit, objections, incumbent_supplier, evidence_quote, research_notes").eq("opportunity_id", id).maybeSingle(),
    supabase.from("radar_sources").select("id, url, title, kind").eq("opportunity_id", id),
    supabase.from("radar_outreach_drafts").select("subject, body").eq("opportunity_id", id).maybeSingle(),
    supabase.from("radar_outreach_log").select("id, channel, subject, body, logged_at").eq("opportunity_id", id),
  ]);
  const actorIds = [
    ...((activity.data ?? []) as Row[]).map((item) => text(item.actor_id)),
    ...((tasks.data ?? []) as Row[]).map((item) => text(item.assignee_id)),
    ...((team.data ?? []) as Row[]).map((item) => text(item.profile_id)),
  ].filter((item): item is string => Boolean(item));
  const names = await profileNames(supabase, actorIds);
  const companyRow = (company.data ?? null) as unknown as Row | null;
  const storedFactors = factors(row.score_factors);
  const storedScore = Number(row.score ?? 0);
  const explained = explainStoredScore(row, storedFactors, storedScore);
  const scoreVersion = explained.replaced ? "rules-v3" : (text(row.score_version) || "rules-v1");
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
    lpa: text(row.lpa),
    applicant: text(row.applicant),
    siteAddress: text(row.site_address),
    score: explained.score,
    scoreVersion,
    factors: explained.factors,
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
    screenStatus: text(row.screen_status) === "relevant" || text(row.screen_status) === "rejected" ? text(row.screen_status)! : "not_screened",
    screenFitScore: numberOrNull(row.screen_fit_score),
    screenCategory: text(row.screen_category),
    screenReason: text(row.screen_reason),
    screenModel: text(row.screen_model),
    screenedAt: text(row.screened_at),
    screenOverride: text(row.screen_override) === "restored" || text(row.screen_override) === "rejected" ? text(row.screen_override) : null,
    preMarket: row.pre_market === true,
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
    company: companyRecord((company.data ?? null) as unknown as Row | null),
    contacts: dedupeContacts([...(contactsOnOpportunity.data ?? []), ...(contactsOnCompany.data ?? [])] as Row[]),
    routes: ((routes.data ?? []) as Row[]).map(routeRecord),
    research: researchRecord((research.data ?? null) as unknown as Row | null),
    sources: ((sources.data ?? []) as Row[]).flatMap((item) => {
      const url = text(item.url);
      if (!url) return [];
      return [{ id: text(item.id) || url, url, title: text(item.title) || url, kind: text(item.kind) || "other" }];
    }),
    draft: draft && (draft.data as unknown as Row | null)
      ? { subject: text((draft.data as unknown as Row).subject) || "", body: text((draft.data as unknown as Row).body) || "" }
      : null,
    outreachLog: ((outreachLog.data ?? []) as Row[])
      .map((item) => ({
        id: text(item.id) || "",
        channel: text(item.channel) || "other",
        subject: text(item.subject) || "",
        body: text(item.body) || "",
        loggedAt: text(item.logged_at) || "",
      }))
      .sort((a, b) => b.loggedAt.localeCompare(a.loggedAt)),
  };
}

function companyRecord(row: Row | null): CompanyRecord | null {
  if (!row || !text(row.id)) return null;
  return {
    id: text(row.id) || "",
    name: text(row.name) || "",
    website: text(row.website) || "",
    sector: text(row.sector) || "",
    businessType: text(row.business_type) || "",
    customerType: text(row.customer_type) || "",
    city: text(row.city) || "",
    region: text(row.region) || "",
    country: text(row.country) || "",
  };
}

function dedupeContacts(rows: Row[]): ContactRecord[] {
  const seen = new Set<string>();
  const contacts: ContactRecord[] = [];
  for (const row of rows) {
    const id = text(row.id);
    if (!id || seen.has(id)) continue;
    seen.add(id);
    contacts.push({
      id,
      name: text(row.name) || "",
      role: text(row.role) || "",
      email: text(row.email) || "",
      phone: text(row.phone) || "",
      linkedinUrl: text(row.linkedin_url) || "",
      sourceUrl: text(row.source_url) || "",
      verification: text(row.verification) || "unverified",
      decisionMaker: row.is_decision_maker === true,
      origin: text(row.origin) || "manual",
    });
  }
  return contacts.sort((a, b) => a.name.localeCompare(b.name));
}

function routeRecord(row: Row): RouteRecord {
  return {
    id: text(row.id) || "",
    kind: text(row.kind) || "other",
    value: text(row.value) || "",
    note: text(row.note) || "",
    origin: text(row.origin) || "manual",
  };
}

function researchRecord(row: Row | null): ResearchRecord | null {
  if (!row) return null;
  return {
    summary: text(row.summary) || "",
    buyingSignal: text(row.buying_signal) || "",
    nextAction: text(row.next_action) || "",
    messagingAngle: text(row.messaging_angle) || "",
    personalisationHook: text(row.personalisation_hook) || "",
    equipmentVerified: strings(row.equipment_verified),
    equipmentInferred: strings(row.equipment_inferred),
    productFit: strings(row.product_fit),
    objections: text(row.objections) || "",
    incumbentSupplier: text(row.incumbent_supplier) || "",
    evidenceQuote: text(row.evidence_quote) || "",
    researchNotes: text(row.research_notes) || "",
  };
}

function strings(value: unknown) {
  return Array.isArray(value) ? value.map((item) => String(item)).filter(Boolean) : [];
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

function explainStoredScore(row: Row, stored: ScoreFactor[], score: number) {
  if (factorsMatchScore(stored, score)) return { score, factors: stored, replaced: false };
  const scored = scoreOpportunity({
    title: text(row.title) || "",
    description: text(row.description) || text(row.scope_summary) || "",
    buyer: text(row.buyer) || "",
    cpvCodes: Array.isArray(row.cpv_codes) ? row.cpv_codes.filter((item): item is string => typeof item === "string") : [],
    valueAmount: numberOrNull(row.value_amount),
    projectStatus: text(row.project_status),
    expectedDate: text(row.expected_date),
    deadline: text(row.deadline),
    source: text(row.source),
    contactName: text(row.contact_name),
    contactEmail: text(row.contact_email),
    contactPhone: text(row.contact_phone),
  }, DEFAULT_RADAR_SETTINGS);
  return {
    replaced: true,
    score: scored.score,
    factors: scored.factors.map((factor) => ({
      key: factor.key,
      label: factor.label,
      points: factor.points,
      reason: factor.reason,
    })),
  };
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
