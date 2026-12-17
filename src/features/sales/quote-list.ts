import { INSTALL_STATUSES, installStatusLabel } from "@/lib/installs/status";

export const QUOTE_ONLY_STATUSES = [
  ["quoted", "Quoted"],
  ["awaiting_subcontractor", "Awaiting subcontractor quote"],
  ["expired", "Expired"],
] as const;

export const QUOTE_LIST_STATUSES = [...QUOTE_ONLY_STATUSES, ...INSTALL_STATUSES] as const;

export const QUOTE_TYPES = [
  ["install", "Install"],
  ["ppm", "PPM & Warranty"],
  ["combined", "Install, PPM & Warranty"],
] as const;

export const QUOTE_SORTS = [
  "order_number",
  "customer_name",
  "quote_type",
  "order_value",
  "install_price",
  "order_weight",
  "created_at",
  "status",
  "assignee_name",
] as const;

export const QUOTE_PAGE_SIZES = [20, 50, 100] as const;

export type QuoteSort = (typeof QUOTE_SORTS)[number];
export type QuoteSortDir = "asc" | "desc";

export type QuoteListRow = {
  id: string;
  orderNumber: string;
  customerName: string;
  orderValue: number | null;
  installPrice: number | null;
  orderWeight: number | null;
  createdAt: string;
  status: string;
  assigneeId: string | null;
  assigneeName: string;
  installId: string | null;
  kind: "install" | "ppm" | "combined";
  source: "install" | "service";
};

export type QuoteListQuery = {
  q: string;
  page: number;
  size: number;
  sort: QuoteSort;
  dir: QuoteSortDir;
  status: string[];
  assignee: string[];
  kind: string[];
  from: string;
  to: string;
};

const DAY = /^\d{4}-\d{2}-\d{2}$/;
const QUOTE_ONLY = new Set<string>(QUOTE_ONLY_STATUSES.map(([id]) => id));

export function defaultQuoteListQuery(size = 20): QuoteListQuery {
  return {
    q: "",
    page: 1,
    size: QUOTE_PAGE_SIZES.includes(size as (typeof QUOTE_PAGE_SIZES)[number]) ? size : 20,
    sort: "created_at",
    dir: "desc",
    status: [],
    assignee: [],
    kind: [],
    from: "",
    to: "",
  };
}

function one(value: string | string[] | undefined) {
  return Array.isArray(value) ? value[0] : value;
}

function many(value: string | string[] | undefined) {
  const raw = Array.isArray(value) ? value.join(",") : value ?? "";
  return raw.split(",").map((item) => item.trim()).filter(Boolean).slice(0, 20);
}

export function parseQuoteListQuery(
  params: Record<string, string | string[] | undefined>,
  sizeCookie: number | null,
): QuoteListQuery {
  const base = defaultQuoteListQuery(sizeCookie ?? 20);
  const sizeRaw = Number(one(params.size) ?? "");
  const sort = one(params.sort);
  const dir = one(params.dir);
  const from = one(params.from) ?? "";
  const to = one(params.to) ?? "";
  return {
    ...base,
    q: (one(params.q) ?? "").slice(0, 80),
    page: Math.max(1, Number(one(params.page) ?? "1") || 1),
    size: QUOTE_PAGE_SIZES.includes(sizeRaw as (typeof QUOTE_PAGE_SIZES)[number]) ? sizeRaw : base.size,
    sort: QUOTE_SORTS.includes(sort as QuoteSort) ? (sort as QuoteSort) : "created_at",
    dir: dir === "asc" || dir === "desc" ? dir : "desc",
    status: many(params.status).filter((status) => QUOTE_LIST_STATUSES.some(([id]) => id === status)),
    assignee: many(params.assignee),
    kind: many(params.kind).filter((kind) => QUOTE_TYPES.some(([id]) => id === kind)),
    from: DAY.test(from) ? from : "",
    to: DAY.test(to) ? to : "",
  };
}

export function resolveQuoteAssignees(query: QuoteListQuery, userId: string): QuoteListQuery {
  return { ...query, assignee: query.assignee.map((id) => (id === "me" ? userId : id)) };
}

export function quoteTypeLabel(kind: string) {
  return QUOTE_TYPES.find(([id]) => id === kind)?.[1] ?? "Install";
}

export function quoteStatusLabel(status: string) {
  const quote = QUOTE_ONLY_STATUSES.find(([id]) => id === status);
  if (quote) return quote[1];
  return installStatusLabel(status);
}

export function quoteListHref(row: Pick<QuoteListRow, "id" | "installId" | "status">) {
  if (row.installId && !QUOTE_ONLY.has(row.status)) return `/sales/installs/${row.installId}`;
  return `/sales/quotes/${row.id}`;
}

export function quoteFactsMissing(row: Pick<QuoteListRow, "kind" | "customerName" | "orderValue" | "orderWeight">) {
  if (row.kind === "ppm") return false;
  return !row.customerName.trim() || row.orderValue == null || row.orderWeight == null;
}

function createdDay(value: string) {
  return value.slice(0, 10);
}

function compareText(left: string, right: string) {
  return left.localeCompare(right, "en-GB", { sensitivity: "base", numeric: true });
}

function sortValue(row: QuoteListRow, sort: QuoteSort) {
  if (sort === "order_number") return row.orderNumber;
  if (sort === "customer_name") return row.customerName;
  if (sort === "assignee_name") return row.assigneeName;
  if (sort === "status") return quoteStatusLabel(row.status);
  if (sort === "quote_type") return quoteTypeLabel(row.kind);
  if (sort === "created_at") return row.createdAt;
  if (sort === "order_value") return row.orderValue;
  if (sort === "install_price") return row.installPrice;
  return row.orderWeight;
}

export function applyQuoteList(rows: QuoteListRow[], query: QuoteListQuery) {
  const needle = query.q.trim().toLowerCase();
  const filtered = rows.filter((row) => {
    if (needle) {
      const haystack = `${row.orderNumber} ${row.customerName}`.toLowerCase();
      if (!haystack.includes(needle)) return false;
    }
    if (query.status.length && !query.status.includes(row.status)) return false;
    if (query.assignee.length && !query.assignee.includes(row.assigneeId ?? "")) return false;
    if (query.kind.length && !query.kind.includes(row.kind)) return false;
    const day = createdDay(row.createdAt);
    if (query.from && day < query.from) return false;
    if (query.to && day > query.to) return false;
    return true;
  });
  const sorted = [...filtered].sort((left, right) => {
    const a = sortValue(left, query.sort);
    const b = sortValue(right, query.sort);
    let order = 0;
    if (typeof a === "number" || typeof b === "number" || a == null || b == null) {
      if (a == null && b == null) order = 0;
      else if (a == null) order = 1;
      else if (b == null) order = -1;
      else order = Number(a) - Number(b);
    } else {
      order = compareText(String(a), String(b));
    }
    const valueOrder = a == null || b == null ? order : query.dir === "asc" ? order : -order;
    if (valueOrder !== 0) return valueOrder;
    const created = compareText(right.createdAt, left.createdAt);
    if (created !== 0) return created;
    return compareText(left.id, right.id);
  });
  const total = sorted.length;
  const pages = Math.max(1, Math.ceil(total / query.size));
  const page = Math.min(query.page, pages);
  const start = (page - 1) * query.size;
  return { rows: sorted.slice(start, start + query.size), total, page, pages };
}

export function quoteListParams(query: QuoteListQuery) {
  const params = new URLSearchParams();
  if (query.q) params.set("q", query.q);
  if (query.page > 1) params.set("page", String(query.page));
  if (query.size !== 20) params.set("size", String(query.size));
  if (query.sort !== "created_at") params.set("sort", query.sort);
  if (query.dir !== "desc") params.set("dir", query.dir);
  if (query.status.length) params.set("status", query.status.join(","));
  if (query.assignee.length) params.set("assignee", query.assignee.join(","));
  if (query.kind.length) params.set("kind", query.kind.join(","));
  if (query.from) params.set("from", query.from);
  if (query.to) params.set("to", query.to);
  return params;
}

export function activeQuoteFilterCount(query: QuoteListQuery) {
  return query.status.length + query.assignee.length + query.kind.length + (query.from ? 1 : 0) + (query.to ? 1 : 0);
}

export function quoteFromBoard(value: unknown): QuoteListRow | null {
  if (!value || typeof value !== "object") return null;
  const row = value as Record<string, unknown>;
  const id = String(row.id ?? "");
  const orderNumber = String(row.orderNumber ?? "").trim();
  if (!id || !orderNumber) return null;
  const kind = row.kind === "ppm" || row.kind === "combined" ? row.kind : "install";
  const number = (value: unknown) => {
    if (value == null || value === "") return null;
    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : null;
  };
  return {
    id,
    orderNumber,
    customerName: String(row.customerName ?? ""),
    orderValue: number(row.orderValue),
    installPrice: number(row.installPrice),
    orderWeight: number(row.orderWeight),
    createdAt: String(row.createdAt ?? ""),
    status: String(row.status ?? "quoted"),
    assigneeId: typeof row.assigneeId === "string" && row.assigneeId ? row.assigneeId : null,
    assigneeName: String(row.assigneeName ?? ""),
    installId: typeof row.installId === "string" && row.installId ? row.installId : null,
    kind,
    source: row.source === "service" ? "service" : "install",
  };
}
