import "server-only";

import { isFixtureMode } from "@/lib/env";
import { createClient } from "@/lib/supabase/server";
import { londonToday } from "@/features/tenders/dates";
import type { TenderFilters, TenderSort } from "@/features/tenders/filters";
import { buildTimeline, noticeFromRadar, type TimelineNotice, type TimelineStep } from "@/features/tenders/timeline";
import {
  OPEN_STAGES,
  isLibraryGroup,
  isSourceKind,
  isStage,
  type LibraryGroup,
  type LibraryStatus,
  type SourceKind,
  type Stage,
} from "@/features/tenders/model";

const PAGE = 25;

const TENDER_COLUMNS = "id, name, buyer, stage, assignee_id, potential_value, currency, submission_deadline, clarification_deadline, award_date, contract_start, contract_end, source_kind, source_url, radar_opportunity_id, outcome_notes, updated_at, created_at, assignee:profiles!tenders_assignee_id_fkey(full_name, email)";

export type TenderRecord = {
  id: string;
  name: string;
  buyer: string;
  stage: Stage;
  assigneeId: string | null;
  assigneeName: string | null;
  potentialValue: number | null;
  currency: string;
  submissionDeadline: string | null;
  clarificationDeadline: string | null;
  awardDate: string | null;
  contractStart: string | null;
  contractEnd: string | null;
  sourceKind: SourceKind;
  sourceUrl: string | null;
  radarOpportunityId: string | null;
  outcomeNotes: string | null;
  updatedAt: string;
  createdAt: string;
};

export type LibraryRecord = {
  id: string;
  group: LibraryGroup;
  title: string;
  ownerId: string | null;
  ownerName: string | null;
  status: LibraryStatus;
  reviewDate: string | null;
  expiryDate: string | null;
  fileName: string | null;
  hasFile: boolean;
  linkUrl: string | null;
  notes: string | null;
  policyMatch: string | null;
  seeded: boolean;
  sortOrder: number;
};

const SORT_COLUMN: Record<TenderSort, string> = {
  updated: "updated_at",
  name: "name",
  buyer: "buyer",
  stage: "stage",
  assignee: "assignee_id",
  value: "potential_value",
  deadline: "submission_deadline",
  award: "award_date",
};

function text(value: unknown) {
  return typeof value === "string" && value.trim() ? value : null;
}

function personName(value: unknown) {
  const row = Array.isArray(value) ? value[0] : value;
  if (!row || typeof row !== "object") return null;
  const person = row as { full_name?: string | null; email?: string | null };
  return text(person.full_name) ?? text(person.email);
}

function money(value: unknown) {
  if (value == null || value === "") return null;
  const amount = typeof value === "number" ? value : Number(value);
  return Number.isFinite(amount) ? amount : null;
}

function asTender(value: unknown): TenderRecord | null {
  if (!value || typeof value !== "object") return null;
  const row = value as Record<string, unknown>;
  if (typeof row.id !== "string" || typeof row.name !== "string") return null;
  const stage = typeof row.stage === "string" && isStage(row.stage) ? row.stage : "to_qualify";
  const source = typeof row.source_kind === "string" && isSourceKind(row.source_kind) ? row.source_kind : "manual";
  return {
    id: row.id,
    name: row.name,
    buyer: typeof row.buyer === "string" ? row.buyer : "",
    stage,
    assigneeId: text(row.assignee_id),
    assigneeName: personName(row.assignee),
    potentialValue: money(row.potential_value),
    currency: typeof row.currency === "string" ? row.currency : "GBP",
    submissionDeadline: text(row.submission_deadline),
    clarificationDeadline: text(row.clarification_deadline),
    awardDate: text(row.award_date),
    contractStart: text(row.contract_start),
    contractEnd: text(row.contract_end),
    sourceKind: source,
    sourceUrl: text(row.source_url),
    radarOpportunityId: text(row.radar_opportunity_id),
    outcomeNotes: text(row.outcome_notes),
    updatedAt: typeof row.updated_at === "string" ? row.updated_at : "",
    createdAt: typeof row.created_at === "string" ? row.created_at : "",
  };
}

function plusDays(day: string, days: number) {
  const [year, month, date] = day.split("-").map(Number);
  return new Date(Date.UTC(year, month - 1, date + days)).toISOString().slice(0, 10);
}

type Filterable = {
  or: (filters: string) => Filterable;
  eq: (column: string, value: unknown) => Filterable;
  is: (column: string, value: null) => Filterable;
  in: (column: string, values: unknown[]) => Filterable;
  not: (column: string, operator: string, value: null) => Filterable;
  lte: (column: string, value: string) => Filterable;
  order: (column: string, options: { ascending: boolean; nullsFirst: boolean }) => Filterable;
};

function applyFilters<T>(request: T, filters: TenderFilters, today: string) {
  let next = request as unknown as Filterable;
  const safe = filters.q.replace(/[%_,]/g, " ").trim();
  if (safe) next = next.or(`name.ilike.%${safe}%,buyer.ilike.%${safe}%`);
  if (filters.assignee === "none") next = next.is("assignee_id", null);
  else if (filters.assignee) next = next.eq("assignee_id", filters.assignee);
  if (filters.stages.length) next = next.in("stage", filters.stages);
  if (filters.source) next = next.eq("source_kind", filters.source);
  if (filters.due) {
    next = next.not("submission_deadline", "is", null).lte("submission_deadline", plusDays(today, 7)).in("stage", OPEN_STAGES);
  }
  next = next.order(SORT_COLUMN[filters.sort], { ascending: filters.dir === "asc", nullsFirst: false });
  return next as T;
}

export async function loadTenderRegister(filters: TenderFilters) {
  const empty = { error: null as string | null, rows: [] as TenderRecord[], total: 0, value: 0, page: 1, pages: 1 };
  if (isFixtureMode()) return empty;
  const supabase = await createClient();
  const today = londonToday();
  const from = (filters.page - 1) * PAGE;
  const request = applyFilters(supabase.from("tenders").select(TENDER_COLUMNS, { count: "exact" }), filters, today);
  const { data, error, count } = await request.range(from, from + PAGE - 1);
  if (error) return { ...empty, error: "The register could not be loaded." };
  const total = count ?? 0;
  const pages = Math.max(1, Math.ceil(total / PAGE));
  const values = applyFilters(supabase.from("tenders").select("potential_value, currency"), filters, today);
  const summed = await values.limit(1000);
  let value = 0;
  for (const row of summed.data ?? []) {
    const amount = money((row as { potential_value?: unknown }).potential_value);
    if (amount != null) value += amount;
  }
  return {
    error: null,
    rows: (data ?? []).map(asTender).filter((row): row is TenderRecord => row != null),
    total,
    value,
    page: Math.min(filters.page, pages),
    pages,
  };
}

export async function loadTender(id: string) {
  if (isFixtureMode()) return null;
  const supabase = await createClient();
  const { data, error } = await supabase.from("tenders").select(TENDER_COLUMNS).eq("id", id).maybeSingle();
  if (error || !data) return null;
  return asTender(data);
}

export async function loadTenderExport(filters: TenderFilters) {
  if (isFixtureMode()) return [] as TenderRecord[];
  const supabase = await createClient();
  const request = applyFilters(
    supabase.from("tenders").select(TENDER_COLUMNS),
    { ...filters, page: 1 },
    londonToday(),
  );
  const { data, error } = await request.limit(1000);
  if (error) return [] as TenderRecord[];
  return (data ?? []).map(asTender).filter((row): row is TenderRecord => row != null);
}

export async function buyerSuggestions() {
  if (isFixtureMode()) return [] as string[];
  const supabase = await createClient();
  const [radar, tenders] = await Promise.all([
    supabase.from("radar_opportunities").select("buyer").eq("opportunity_type", "tender").limit(1000),
    supabase.from("tenders").select("buyer").limit(1000),
  ]);
  const names = new Set<string>();
  for (const row of [...(radar.data ?? []), ...(tenders.data ?? [])]) {
    const buyer = text((row as { buyer?: unknown }).buyer);
    if (buyer && buyer !== "Not published") names.add(buyer);
  }
  return [...names].sort((a, b) => a.localeCompare(b, "en-GB")).slice(0, 300);
}

export async function salesOwners() {
  const supabase = await createClient();
  const { data } = await supabase.rpc("radar_owner_choices");
  if (!Array.isArray(data)) return [] as { id: string; name: string }[];
  return data.flatMap((item) => {
    if (!item || typeof item !== "object") return [];
    const row = item as { id?: string; full_name?: string };
    return row.id ? [{ id: row.id, name: row.full_name || "Colleague" }] : [];
  });
}

export async function trackedTenderMap(opportunityIds: string[]) {
  if (isFixtureMode() || opportunityIds.length === 0) return {} as Record<string, string>;
  const supabase = await createClient();
  const { data, error } = await supabase.from("tenders").select("id, radar_opportunity_id").in("radar_opportunity_id", opportunityIds);
  if (error || !Array.isArray(data)) return {} as Record<string, string>;
  const map: Record<string, string> = {};
  for (const row of data) {
    const item = row as { id?: string; radar_opportunity_id?: string | null };
    if (item.id && item.radar_opportunity_id) map[item.radar_opportunity_id] = item.id;
  }
  return map;
}

function asLibrary(value: unknown): LibraryRecord | null {
  if (!value || typeof value !== "object") return null;
  const row = value as Record<string, unknown>;
  if (typeof row.id !== "string" || typeof row.title !== "string") return null;
  if (typeof row.group_key !== "string" || !isLibraryGroup(row.group_key)) return null;
  const status = row.status === "draft" || row.status === "current" || row.status === "missing" ? row.status : "missing";
  return {
    id: row.id,
    group: row.group_key,
    title: row.title,
    ownerId: text(row.owner_id),
    ownerName: personName(row.owner),
    status,
    reviewDate: text(row.review_date),
    expiryDate: text(row.expiry_date),
    fileName: text(row.file_name),
    hasFile: Boolean(text(row.storage_path)),
    linkUrl: text(row.link_url),
    notes: text(row.notes),
    policyMatch: text(row.policy_match),
    seeded: Boolean(text(row.seed_key)),
    sortOrder: typeof row.sort_order === "number" ? row.sort_order : 0,
  };
}

export async function loadLibrary() {
  if (isFixtureMode()) return [] as LibraryRecord[];
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("bid_library_items")
    .select("id, group_key, title, owner_id, status, review_date, expiry_date, storage_path, file_name, link_url, notes, policy_match, seed_key, sort_order, owner:profiles!bid_library_items_owner_id_fkey(full_name, email)")
    .order("sort_order", { ascending: true })
    .limit(200);
  if (error || !Array.isArray(data)) return [] as LibraryRecord[];
  return data.map(asLibrary).filter((row): row is LibraryRecord => row != null);
}

export async function loadPolicies() {
  if (isFixtureMode()) return [] as { id: string; title: string; status: string }[];
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("tender_policy_matches");
  if (error || !Array.isArray(data)) return [];
  return data.flatMap((row) => {
    const item = row as { id?: string; title?: string; status?: string };
    return item.id && item.title ? [{ id: item.id, title: item.title, status: item.status ?? "draft" }] : [];
  });
}

export type SubcontractorSummary = {
  id: string;
  name: string;
  status: string;
  insuranceExpiry: string | null;
};

export async function loadSubcontractorSummaries() {
  if (isFixtureMode()) return [] as SubcontractorSummary[];
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("subcontractor_list");
  if (error || !Array.isArray(data)) return [] as SubcontractorSummary[];
  return data.flatMap((row) => {
    if (!row || typeof row !== "object") return [];
    const item = row as { id?: string; name?: string; status?: string; insurance?: { expiresOn?: string | null }[] };
    if (!item.id || !item.name) return [];
    const dates = (item.insurance ?? []).map((doc) => text(doc.expiresOn)).filter((day): day is string => Boolean(day)).sort();
    return [{ id: item.id, name: item.name, status: item.status ?? "", insuranceExpiry: dates[0] ?? null }];
  });
}

export async function loadLinkedLibraryIds(tenderId: string) {
  if (isFixtureMode()) return [] as string[];
  const supabase = await createClient();
  const { data, error } = await supabase.from("tender_library_links").select("library_item_id").eq("tender_id", tenderId);
  if (error || !Array.isArray(data)) return [];
  return data.flatMap((row) => {
    const id = (row as { library_item_id?: string }).library_item_id;
    return id ? [id] : [];
  });
}

export async function loadTimeline(tender: TenderRecord): Promise<TimelineStep[]> {
  const today = londonToday();
  if (tender.sourceKind === "radar" && tender.radarOpportunityId && !isFixtureMode()) {
    const notices = await radarNotices(tender.radarOpportunityId);
    if (notices.length) return buildTimeline(notices, today);
  }
  return buildTimeline([
    {
      title: tender.name,
      href: tender.sourceUrl,
      tags: ["tender"],
      published: null,
      clarification: tender.clarificationDeadline,
      close: tender.submissionDeadline,
      award: tender.awardDate,
      start: tender.contractStart,
      expiry: tender.contractEnd,
      current: true,
    },
  ], today);
}

async function radarNotices(opportunityId: string): Promise<TimelineNotice[]> {
  const supabase = await createClient();
  const columns = "id, ocid, title, url, published_at, deadline, expected_award_date, raw_payload, opportunity_type";
  const { data } = await supabase.from("radar_opportunities").select(columns).eq("id", opportunityId).maybeSingle();
  if (!data || typeof data !== "object") return [];
  const row = data as Record<string, unknown>;
  if (row.opportunity_type !== "tender") return [];
  let rows = [row];
  const ocid = text(row.ocid);
  if (ocid) {
    const related = await supabase.from("radar_opportunities").select(columns).eq("ocid", ocid).eq("opportunity_type", "tender").limit(12);
    if (Array.isArray(related.data) && related.data.length) rows = related.data as Record<string, unknown>[];
  }
  return rows
    .map((item) => noticeFromRadar({
      title: typeof item.title === "string" ? item.title : "Notice",
      url: text(item.url),
      publishedAt: text(item.published_at),
      deadline: text(item.deadline),
      expectedAwardDate: text(item.expected_award_date),
      raw: item.raw_payload,
      current: item.id === opportunityId,
    }))
    .sort((a, b) => (a.published ?? "").localeCompare(b.published ?? ""));
}

export async function currentLibraryFiles() {
  if (isFixtureMode()) return [] as { title: string; group: string; path: string | null; fileName: string | null; linkUrl: string | null }[];
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("bid_library_items")
    .select("title, group_key, storage_path, file_name, link_url, status")
    .eq("status", "current")
    .order("group_key")
    .limit(200);
  if (error || !Array.isArray(data)) return [];
  return data.flatMap((row) => {
    const item = row as { title?: string; group_key?: string; storage_path?: string | null; file_name?: string | null; link_url?: string | null };
    if (!item.title || !item.group_key) return [];
    return [{
      title: item.title,
      group: item.group_key,
      path: text(item.storage_path),
      fileName: text(item.file_name),
      linkUrl: text(item.link_url),
    }];
  });
}
