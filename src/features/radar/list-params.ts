import { screenHidden } from "@/features/radar/screen-state";

export const LIST_SORTS = [
  "company_name",
  "score",
  "priority_rank",
  "est_value_high",
  "project_status_rank",
  "expected_date",
  "outreach_rank",
  "discovered_at",
  "next_follow_up",
] as const;

export type ListSort = (typeof LIST_SORTS)[number];
export type SortDir = "asc" | "desc";

export const PAGE_SIZES = [20, 50, 100] as const;

export const LIST_VIEWS = [
  { id: "open", label: "All open" },
  { id: "hot", label: "Hot" },
  { id: "immediate", label: "Immediate action" },
  { id: "uncontacted", label: "Uncontacted" },
  { id: "mine", label: "Assigned to me" },
  { id: "contacts", label: "With contacts" },
  { id: "no-contacts", label: "Without contacts" },
  { id: "converted", label: "Converted" },
  { id: "rejected", label: "Rejected" },
  { id: "ai-rejected", label: "AI rejected" },
  { id: "archived", label: "Archived" },
] as const;

export type ListQuery = {
  q: string;
  page: number;
  size: number;
  sort: ListSort;
  dir: SortDir;
  kind: string[];
  projectStatus: string[];
  priority: string[];
  scoreMin: number | null;
  scoreMax: number | null;
  outreach: string[];
  owner: string[];
  contacts: "" | "has" | "none";
  region: string[];
  discovered: "" | "7" | "30" | "90";
  discoveredFrom: string;
  discoveredTo: string;
  source: string[];
  pipeline: "open" | "converted" | "rejected" | "archived";
  immediate: boolean;
  screen: "" | "rejected";
};

const TEXT_FIRST_ASC = new Set<ListSort>(["company_name"]);

export function defaultListQuery(size = 20): ListQuery {
  return {
    q: "",
    page: 1,
    size: PAGE_SIZES.includes(size as (typeof PAGE_SIZES)[number]) ? size : 20,
    sort: "score",
    dir: "desc",
    kind: [],
    projectStatus: [],
    priority: [],
    scoreMin: null,
    scoreMax: null,
    outreach: [],
    owner: [],
    contacts: "",
    region: [],
    discovered: "",
    discoveredFrom: "",
    discoveredTo: "",
    source: [],
    pipeline: "open",
    immediate: false,
    screen: "",
  };
}

function list(value: string | string[] | undefined) {
  const raw = Array.isArray(value) ? value.join(",") : value ?? "";
  return raw.split(",").map((item) => item.trim()).filter(Boolean).slice(0, 20);
}

function numberOrNull(value: string | undefined) {
  if (!value) return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

export function parseListQuery(
  params: Record<string, string | string[] | undefined>,
  sizeCookie: number | null,
): ListQuery {
  const base = defaultListQuery(sizeCookie ?? 20);
  const sizeRaw = Number(one(params.size) ?? "");
  const sort = one(params.sort);
  const dir = one(params.dir);
  const pipeline = one(params.pipeline);
  const contacts = one(params.contacts);
  const discovered = one(params.discovered);
  return {
    ...base,
    q: (one(params.q) ?? "").slice(0, 80),
    page: Math.max(1, Number(one(params.page) ?? "1") || 1),
    size: PAGE_SIZES.includes(sizeRaw as (typeof PAGE_SIZES)[number]) ? sizeRaw : base.size,
    sort: LIST_SORTS.includes(sort as ListSort) ? (sort as ListSort) : "score",
    dir: dir === "asc" || dir === "desc" ? dir : "desc",
    kind: list(params.kind),
    projectStatus: list(params.status),
    priority: list(params.priority),
    scoreMin: numberOrNull(one(params.scoreMin)),
    scoreMax: numberOrNull(one(params.scoreMax)),
    outreach: list(params.outreach),
    owner: list(params.owner),
    contacts: contacts === "has" || contacts === "none" ? contacts : "",
    region: list(params.region),
    discovered: discovered === "7" || discovered === "30" || discovered === "90" ? discovered : "",
    discoveredFrom: one(params.from) ?? "",
    discoveredTo: one(params.to) ?? "",
    source: list(params.source),
    pipeline: pipeline === "converted" || pipeline === "rejected" || pipeline === "archived" || pipeline === "open" ? pipeline : "open",
    immediate: one(params.immediate) === "1",
    screen: one(params.screen) === "rejected" ? "rejected" : "",
  };
}

function one(value: string | string[] | undefined) {
  return Array.isArray(value) ? value[0] : value;
}

export function nextSort(current: ListQuery, sort: ListSort): Pick<ListQuery, "sort" | "dir" | "page"> {
  if (current.sort !== sort) {
    return { sort, dir: TEXT_FIRST_ASC.has(sort) ? "asc" : "desc", page: 1 };
  }
  return { sort, dir: current.dir === "desc" ? "asc" : "desc", page: 1 };
}

export function activeFilterCount(query: ListQuery) {
  return [
    query.kind.length,
    query.projectStatus.length,
    query.priority.length,
    query.scoreMin != null || query.scoreMax != null ? 1 : 0,
    query.outreach.length,
    query.owner.length,
    query.contacts ? 1 : 0,
    query.region.length,
    query.discovered || query.discoveredFrom || query.discoveredTo ? 1 : 0,
    query.source.length,
    query.pipeline === "open" ? 0 : 1,
    query.immediate ? 1 : 0,
    query.screen === "rejected" ? 1 : 0,
  ].reduce((sum, item) => sum + item, 0);
}

export function toSearchParams(query: ListQuery) {
  const params = new URLSearchParams();
  if (query.q) params.set("q", query.q);
  if (query.page > 1) params.set("page", String(query.page));
  if (query.size !== 20) params.set("size", String(query.size));
  if (query.sort !== "score") params.set("sort", query.sort);
  if (query.dir !== "desc") params.set("dir", query.dir);
  if (query.kind.length) params.set("kind", query.kind.join(","));
  if (query.projectStatus.length) params.set("status", query.projectStatus.join(","));
  if (query.priority.length) params.set("priority", query.priority.join(","));
  if (query.scoreMin != null) params.set("scoreMin", String(query.scoreMin));
  if (query.scoreMax != null) params.set("scoreMax", String(query.scoreMax));
  if (query.outreach.length) params.set("outreach", query.outreach.join(","));
  if (query.owner.length) params.set("owner", query.owner.join(","));
  if (query.contacts) params.set("contacts", query.contacts);
  if (query.region.length) params.set("region", query.region.join(","));
  if (query.discovered) params.set("discovered", query.discovered);
  if (query.discoveredFrom) params.set("from", query.discoveredFrom);
  if (query.discoveredTo) params.set("to", query.discoveredTo);
  if (query.source.length) params.set("source", query.source.join(","));
  if (query.pipeline !== "open") params.set("pipeline", query.pipeline);
  if (query.immediate) params.set("immediate", "1");
  if (query.screen === "rejected") params.set("screen", "rejected");
  return params;
}

export type ListRow = {
  id: string;
  company_name: string | null;
  headline: string | null;
  title: string | null;
  kind: string | null;
  place: string | null;
  region: string | null;
  score: number | null;
  priority: string | null;
  priority_rank: number | null;
  est_value_low: number | null;
  est_value_high: number | null;
  project_status: string | null;
  project_status_rank: number | null;
  timing_text: string | null;
  expected_date: string | null;
  outreach_status: string | null;
  outreach_rank: number | null;
  owner_id: string | null;
  owner_name: string | null;
  discovered_at: string | null;
  next_follow_up: string | null;
  status: string | null;
  archived_at: string | null;
  source: string | null;
  contact_count: number | null;
  search_text: string | null;
  postcode: string | null;
  buyer: string | null;
  lpa: string | null;
  site_address?: string | null;
  applicant?: string | null;
  screen_status?: string | null;
  screen_reason?: string | null;
  screen_category?: string | null;
  screen_fit_score?: number | null;
  screen_override?: string | null;
  pre_market?: boolean | null;
};

function compareValue(left: unknown, right: unknown, dir: SortDir) {
  const empty = (value: unknown) => value == null || value === "";
  if (empty(left) && empty(right)) return 0;
  if (empty(left)) return 1;
  if (empty(right)) return -1;
  const a = typeof left === "number" ? left : String(left).toLowerCase();
  const b = typeof right === "number" ? right : String(right).toLowerCase();
  const order = a < b ? -1 : a > b ? 1 : 0;
  return dir === "asc" ? order : -order;
}

export function applyListQuery(rows: ListRow[], query: ListQuery, today = new Date()) {
  const needle = query.q.trim().toLowerCase();
  const filtered = rows.filter((row) => matches(row, query, needle, today));
  const sorted = [...filtered].sort((left, right) => {
    const primary = compareValue(left[query.sort], right[query.sort], query.dir);
    if (primary !== 0) return primary;
    const discovered = compareValue(left.discovered_at, right.discovered_at, "desc");
    if (discovered !== 0) return discovered;
    return compareValue(left.id, right.id, "asc");
  });
  const pages = Math.max(1, Math.ceil(sorted.length / query.size));
  const page = Math.min(query.page, pages);
  const start = (page - 1) * query.size;
  return { rows: sorted.slice(start, start + query.size), total: sorted.length, page, pages };
}

function matches(row: ListRow, query: ListQuery, needle: string, today: Date) {
  const hidden = screenHidden(row);
  if (query.screen === "rejected") {
    if (!hidden) return false;
  } else if (query.pipeline === "open" && hidden) return false;
  if (query.pipeline === "open" && (row.archived_at || row.status === "dismissed" || row.status === "pushed_to_hubspot")) return false;
  if (query.pipeline === "converted" && row.status !== "pushed_to_hubspot") return false;
  if (query.pipeline === "rejected" && row.status !== "dismissed") return false;
  if (query.pipeline === "archived" && !row.archived_at) return false;
  if (needle) {
    const hay = `${row.search_text ?? ""} ${row.company_name ?? ""}`.toLowerCase();
    if (!hay.includes(needle)) return false;
  }
  if (query.kind.length && !query.kind.includes(String(row.kind))) return false;
  if (query.projectStatus.length && !query.projectStatus.includes(String(row.project_status))) return false;
  if (query.priority.length && !query.priority.includes(String(row.priority))) return false;
  if (query.scoreMin != null && Number(row.score ?? -1) < query.scoreMin) return false;
  if (query.scoreMax != null && Number(row.score ?? 999) > query.scoreMax) return false;
  if (query.outreach.length && !query.outreach.includes(String(row.outreach_status))) return false;
  if (query.owner.length) {
    const unassigned = query.owner.includes("unassigned") && !row.owner_id;
    const named = query.owner.includes(String(row.owner_id));
    if (!unassigned && !named) return false;
  }
  if (query.contacts === "has" && !(Number(row.contact_count) > 0)) return false;
  if (query.contacts === "none" && Number(row.contact_count) > 0) return false;
  if (query.region.length && !query.region.includes(String(row.region))) return false;
  if (query.source.length && !query.source.includes(String(row.source))) return false;
  if (!withinDiscovered(row.discovered_at, query, today)) return false;
  if (query.immediate) {
    if (!row.expected_date) return false;
    const expected = new Date(`${row.expected_date.slice(0, 10)}T00:00:00Z`).getTime();
    const limit = today.getTime() + IMMEDIATE_DAYS * 86_400_000;
    if (expected > limit) return false;
  }
  return true;
}

function withinDiscovered(value: string | null, query: ListQuery, today: Date) {
  if (!query.discovered && !query.discoveredFrom && !query.discoveredTo) return true;
  if (!value) return false;
  const date = new Date(value);
  if (!Number.isFinite(date.valueOf())) return false;
  if (query.discovered) {
    const days = Number(query.discovered);
    const cutoff = today.getTime() - days * 86_400_000;
    return date.getTime() >= cutoff;
  }
  if (query.discoveredFrom && date.toISOString().slice(0, 10) < query.discoveredFrom) return false;
  if (query.discoveredTo && date.toISOString().slice(0, 10) > query.discoveredTo) return false;
  return true;
}

export function viewQuery(id: string, current: ListQuery): ListQuery {
  const next = defaultListQuery(current.size);
  next.q = current.q;
  if (id === "hot") next.priority = ["hot"];
  if (id === "immediate") next.immediate = true;
  if (id === "uncontacted") next.outreach = ["not_contacted"];
  if (id === "mine") next.owner = ["me"];
  if (id === "contacts") next.contacts = "has";
  if (id === "no-contacts") next.contacts = "none";
  if (id === "converted") next.pipeline = "converted";
  if (id === "rejected") next.pipeline = "rejected";
  if (id === "ai-rejected") next.screen = "rejected";
  if (id === "archived") next.pipeline = "archived";
  return next;
}

export const IMMEDIATE_DAYS = 90;
