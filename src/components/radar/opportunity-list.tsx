"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useState, useTransition } from "react";
import { Check, ChevronDown, ChevronUp, Filter, Search, X } from "lucide-react";
import { bulkUpdateOpportunities, saveRadarView } from "@/features/radar/actions";
import { opportunityIdentity } from "@/features/radar/identity";
import {
  LIST_VIEWS,
  activeFilterCount,
  nextSort,
  toSearchParams,
  type ListQuery,
  type ListRow,
  type ListSort,
} from "@/features/radar/list-params";
import { Checkbox } from "@/components/ui/checkbox";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { cn } from "@/lib/utils";

const KINDS = [
  ["tender", "Tender"],
  ["planning", "Planning"],
  ["new_opening", "New opening"],
  ["expansion", "Expansion"],
  ["new_development", "New development"],
  ["refurbishment", "Refurbishment"],
] as const;

const STATUSES = [
  ["signal", "Signal"],
  ["planning_submitted", "Planning submitted"],
  ["planning_granted", "Planning granted"],
  ["premises_secured", "Premises secured"],
  ["fit_out", "Fit-out"],
  ["opening_soon", "Opening soon"],
  ["open", "Open"],
  ["tendering", "Tendering"],
  ["awarded", "Awarded"],
  ["unknown", "Unknown"],
] as const;

const OUTREACH = [
  ["not_contacted", "Not contacted"],
  ["contacted", "Contacted"],
  ["replied", "Replied"],
  ["meeting", "Meeting"],
  ["quoted", "Quoted"],
  ["won", "Won"],
  ["lost", "Lost"],
] as const;

const REGIONS = ["London", "South East", "South West", "East of England", "East Midlands", "West Midlands", "Yorkshire and The Humber", "North West", "North East", "Wales", "Scotland", "Northern Ireland"];
const SOURCES = [
  ["find-a-tender", "Find a Tender"],
  ["contracts-finder", "Contracts Finder"],
  ["planit", "PlanIt"],
  ["planindex", "PlanIndex"],
  ["companies-house", "Companies House"],
  ["news", "News"],
  ["operator-site", "Operator site"],
  ["import", "Import"],
] as const;

const label = (pairs: readonly (readonly [string, string])[], value: string | null) => pairs.find((item) => item[0] === value)?.[1] ?? value ?? "";

export function OpportunityList({
  query,
  rows,
  total,
  page,
  pages,
  owners,
  canEdit,
  viewCounts,
  savedViews,
  tracked = {},
}: {
  query: ListQuery;
  rows: ListRow[];
  total: number;
  page: number;
  pages: number;
  owners: { id: string; name: string }[];
  canEdit: boolean;
  viewCounts: Record<string, number>;
  savedViews: { id: string; name: string; query: string }[];
  tracked?: Record<string, string>;
}) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [selected, setSelected] = useState<string[]>([]);
  const [anchor, setAnchor] = useState<string | null>(null);
  const [rejectOpen, setRejectOpen] = useState(false);
  const [message, setMessage] = useState("");
  const filters = activeFilterCount(query);

  function push(next: ListQuery) {
    const params = toSearchParams(next);
    router.push(params.size ? `/sales/radar?${params}` : "/sales/radar");
  }

  function toggle(id: string, shift: boolean) {
    setSelected((current) => {
      if (shift && anchor) {
        const ids = rows.map((row) => row.id);
        const startAt = ids.indexOf(anchor);
        const endAt = ids.indexOf(id);
        if (startAt >= 0 && endAt >= 0) {
          const [from, to] = startAt < endAt ? [startAt, endAt] : [endAt, startAt];
          return [...new Set([...current, ...ids.slice(from, to + 1)])];
        }
      }
      setAnchor(id);
      return current.includes(id) ? current.filter((item) => item !== id) : [...current, id];
    });
  }

  const pageIds = rows.map((row) => row.id);
  const allSelected = pageIds.length > 0 && pageIds.every((id) => selected.includes(id));
  const chips = useMemo(() => filterChips(query, owners), [query, owners]);

  return (
    <div className="space-y-4 pb-24">
      <div className="flex flex-wrap items-center gap-3">
        <label className="relative min-w-56 flex-1">
          <span className="sr-only">Search</span>
          <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-grey" aria-hidden="true" />
          <input
            defaultValue={query.q}
            placeholder="Search"
            className="h-11 w-full rounded-full border border-line bg-field pr-3 pl-9 text-sm"
            onChange={(event) => {
              const value = event.target.value;
              window.clearTimeout((event.target as HTMLInputElement & { timer?: number }).timer);
              (event.target as HTMLInputElement & { timer?: number }).timer = window.setTimeout(() => push({ ...query, q: value, page: 1 }), 300);
            }}
          />
        </label>
        <Popover>
          <PopoverTrigger className="hover-chip inline-flex h-11 items-center gap-2 rounded-full border border-line bg-card px-4 text-sm font-semibold">
            <Filter className="size-4" aria-hidden="true" />
            Filter
            {filters ? <span className="rounded-full bg-ink px-1.5 text-xs text-paper">{filters}</span> : null}
          </PopoverTrigger>
          <PopoverContent align="start" className="max-h-[70vh] w-80 overflow-auto p-4">
            <FilterFields query={query} owners={owners} onChange={(next) => push({ ...next, page: 1 })} />
          </PopoverContent>
        </Popover>
        <p className="ml-auto text-sm text-grey">{total} {total === 1 ? "opportunity" : "opportunities"}</p>
        <label className="text-sm">
          <span className="sr-only">Per page</span>
          <select
            className="hover-surface h-11 rounded-full border border-line bg-card px-3"
            value={query.size}
            onChange={(event) => {
              const size = Number(event.target.value);
              document.cookie = `radar_size=${size}; Path=/; Max-Age=31536000; SameSite=Lax`;
              push({ ...query, size, page: 1 });
            }}
          >
            {[20, 50, 100].map((size) => <option key={size} value={size}>{size} / page</option>)}
          </select>
        </label>
        <Popover>
          <PopoverTrigger className="hover-chip inline-flex h-11 items-center gap-2 rounded-full border border-line bg-card px-4 text-sm font-semibold">
            Views
            <ChevronDown className="size-4" aria-hidden="true" />
          </PopoverTrigger>
          <PopoverContent align="end" className="w-64 p-2">
            <ul>
              {LIST_VIEWS.map((view) => (
                <li key={view.id}>
                  <button type="button" className="hover-surface flex min-h-11 w-full items-center justify-between rounded-xl px-3 text-sm font-semibold" onClick={() => push(viewToQuery(view.id, query))}>
                    {view.label}
                    <span className="font-mono text-xs text-grey">{viewCounts[view.id] ?? 0}</span>
                  </button>
                </li>
              ))}
              {savedViews.map((view) => (
                <li key={view.id}>
                  <button type="button" className="hover-surface flex min-h-11 w-full items-center rounded-xl px-3 text-sm font-semibold" onClick={() => router.push(view.query ? `/sales/radar?${view.query}` : "/sales/radar")}>
                    {view.name}
                  </button>
                </li>
              ))}
            </ul>
            <form className="mt-2 flex gap-2 border-t border-line pt-2" onSubmit={(event) => { event.preventDefault(); const name = String(new FormData(event.currentTarget).get("name") ?? ""); start(async () => { const result = await saveRadarView(name, toSearchParams(query).toString()); if (result) setMessage(result.message); router.refresh(); }); }}>
              <input name="name" aria-label="View name" placeholder="View name" className="h-10 min-w-0 flex-1 rounded-full border border-line px-3 text-sm" />
              <button type="submit" className="hover-chip h-10 rounded-full border border-line px-3 text-sm font-semibold">Save view</button>
            </form>
          </PopoverContent>
        </Popover>
      </div>
      {chips.length ? (
        <div className="flex flex-wrap items-center gap-2">
          {chips.map((chip) => (
            <button key={chip.label} type="button" className="hover-chip inline-flex h-8 items-center gap-1 rounded-full border border-line px-3 text-xs font-semibold" onClick={() => push(chip.clear)}>
              {chip.label}
              <X className="size-3" aria-hidden="true" />
            </button>
          ))}
          <button type="button" className="hover-link text-xs font-semibold underline" onClick={() => push({ ...query, ...clearedFilters(query), page: 1 })}>Clear all</button>
        </div>
      ) : null}
      {message ? <p role="status" className="text-sm">{message}</p> : null}
      <div className="hidden overflow-x-auto rounded-3xl border border-line bg-card md:block">
        <table className="w-full table-fixed text-left text-xs">
          <colgroup>
            {(canEdit
              ? ["w-[4%]", "w-[20%]", "w-[7%]", "w-[8%]", "w-[11%]", "w-[12%]", "w-[10%]", "w-[10%]", "w-[9%]", "w-[9%]"]
              : ["w-[24%]", "w-[8%]", "w-[8%]", "w-[11%]", "w-[12%]", "w-[10%]", "w-[10%]", "w-[9%]", "w-[8%]"]
            ).map((width, index) => <col key={`${index}-${width}`} className={width} />)}
          </colgroup>
          <thead>
            <tr className="border-b border-line text-xs text-grey">
              {canEdit ? <th className="px-2 py-3"><Checkbox checked={allSelected} onCheckedChange={() => setSelected(allSelected ? [] : pageIds)} aria-label="Select page" /></th> : null}
              <SortHead label="Company / opportunity" sort="company_name" query={query} onSort={(sort) => push({ ...query, ...nextSort(query, sort) })} />
              <SortHead label="Score" sort="score" query={query} onSort={(sort) => push({ ...query, ...nextSort(query, sort) })} />
              <SortHead label="Priority" sort="priority_rank" query={query} onSort={(sort) => push({ ...query, ...nextSort(query, sort) })} />
              <SortHead label="Est. value" sort="est_value_high" query={query} onSort={(sort) => push({ ...query, ...nextSort(query, sort) })} />
              <SortHead label="Status" sort="project_status_rank" query={query} onSort={(sort) => push({ ...query, ...nextSort(query, sort) })} />
              <SortHead label="Timing" sort="expected_date" query={query} onSort={(sort) => push({ ...query, ...nextSort(query, sort) })} />
              <SortHead label="Outreach" sort="outreach_rank" query={query} onSort={(sort) => push({ ...query, ...nextSort(query, sort) })} />
              <SortHead label="Discovered" sort="discovered_at" query={query} onSort={(sort) => push({ ...query, ...nextSort(query, sort) })} />
              <SortHead label="Follow-up" sort="next_follow_up" query={query} onSort={(sort) => push({ ...query, ...nextSort(query, sort) })} />
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => {
              const identity = rowIdentity(row);
              const headline = row.headline || row.title || "";
              const where = [label(KINDS, row.kind), identity.location].filter(Boolean).join(" · ");
              return (
              <tr key={row.id} className={cn("hover-row border-b border-line", selected.includes(row.id) && "bg-selected")} aria-selected={selected.includes(row.id)}>
                {canEdit ? (
                  <td className="max-w-0 overflow-hidden whitespace-nowrap px-1.5 py-3" onClick={(event) => event.stopPropagation()}>
                    <Checkbox checked={selected.includes(row.id)} onClick={(event) => { event.preventDefault(); toggle(row.id, event.shiftKey); }} aria-label={`Select ${identity.name}`} />
                  </td>
                ) : null}
                <td className="w-[34%] max-w-0 overflow-hidden px-1.5 py-3">
                  <Link href={`/sales/radar/${row.id}`} className="hover-surface block min-w-0 rounded-xl px-1 py-1">
                    {row.pre_market ? <span className="mb-1 inline-flex rounded-full border border-line px-2 py-0.5 text-xs font-semibold">Pre-market</span> : null}
                    <span className="block truncate font-semibold">{identity.name}</span>
                    <span className="line-clamp-2 break-words" title={headline}>{headline}</span>
                    <span className="block truncate text-xs text-grey">{where || "—"}</span>
                    {screenLine(row, query) ? <span className="mt-1 line-clamp-1 text-xs text-grey" title={screenLine(row, query)}>{screenLine(row, query)}</span> : null}
                  </Link>
                  {row.kind === "tender" && tracked[row.id] ? (
                    <Link href={`/sales/tenders/${tracked[row.id]}`} className="hover-link mt-1 inline-flex text-xs font-semibold underline">Tracked</Link>
                  ) : null}
                </td>
                <td className="max-w-0 overflow-hidden whitespace-nowrap px-1.5 py-3 font-mono">{row.score ?? "—"}<span className="mt-1 block h-1.5 w-full max-w-10 overflow-hidden rounded-full bg-line"><span className="block h-full bg-ink" style={{ width: `${Math.max(0, Math.min(100, Number(row.score ?? 0)))}%` }} /></span></td>
                <td className="max-w-0 overflow-hidden whitespace-nowrap px-1.5 py-3"><Priority value={row.priority} /></td>
                <td className="max-w-0 overflow-hidden whitespace-nowrap px-1.5 py-3">{moneyRange(row.est_value_low, row.est_value_high)}</td>
                <td className="max-w-0 overflow-hidden whitespace-nowrap px-1.5 py-3" title={label(STATUSES, row.project_status) || ""}>{label(STATUSES, row.project_status) || "—"}</td>
                <td className="max-w-0 overflow-hidden whitespace-nowrap px-1.5 py-3" title={row.timing_text ?? ""}>{row.timing_text || "—"}</td>
                <td className="max-w-0 overflow-hidden whitespace-nowrap px-1.5 py-3">
                  <span className={cn("inline-flex max-w-full truncate rounded-full border px-2 py-0.5 text-xs font-semibold", row.outreach_status === "contacted" ? "border-transparent bg-emerald-700 text-white" : "border-line")} title={label(OUTREACH, row.outreach_status)}>{label(OUTREACH, row.outreach_status)}</span>
                  <span className={cn("mt-1 block truncate text-xs", row.owner_name ? "text-grey" : "font-semibold text-red")}>{row.owner_name || "Unassigned"}</span>
                </td>
                <td className="max-w-0 overflow-hidden whitespace-nowrap px-1.5 py-3">{dateLabel(row.discovered_at)}</td>
                <td className={cn("max-w-0 overflow-hidden whitespace-nowrap px-1.5 py-3", overdue(row.next_follow_up) && "font-semibold text-red")}>{dateLabel(row.next_follow_up)}</td>
              </tr>
              );
            })}
          </tbody>
        </table>
        {rows.length === 0 ? <p className="p-5 text-sm text-grey">None yet</p> : null}
      </div>
      <ul className="space-y-3 md:hidden">
        {rows.map((row) => {
          const identity = rowIdentity(row);
          const headline = row.headline || row.title || "";
          return (
          <li key={row.id}>
            <Link href={`/sales/radar/${row.id}`} className="hover-card block rounded-3xl border border-line bg-card p-4">
              {row.pre_market ? <span className="mb-1 inline-flex rounded-full border border-line px-2 py-0.5 text-xs font-semibold">Pre-market</span> : null}
              <span className="font-semibold">{identity.name}</span>
              <span className="mt-1 line-clamp-2 block text-sm" title={headline}>{headline}</span>
              <span className="mt-2 block font-mono text-sm">{row.score ?? "—"} · {label(STATUSES, row.project_status) || "—"}</span>
              {screenLine(row, query) ? <span className="mt-1 line-clamp-1 text-sm text-grey" title={screenLine(row, query)}>{screenLine(row, query)}</span> : null}
            </Link>
            {row.kind === "tender" && tracked[row.id] ? (
              <Link href={`/sales/tenders/${tracked[row.id]}`} className="hover-link mt-2 inline-flex text-sm font-semibold underline">Tracked</Link>
            ) : null}
          </li>
          );
        })}
        {rows.length === 0 ? <li className="text-sm text-grey">None yet</li> : null}
      </ul>
      <nav className="flex flex-wrap items-center justify-between gap-3 text-sm" aria-label="Pagination">
        <button type="button" className="hover-chip h-11 rounded-full border border-line px-4 font-semibold disabled:opacity-40" disabled={page <= 1} onClick={() => push({ ...query, page: page - 1 })}>Prev</button>
        <span className="font-mono">{page} / {pages}</span>
        <button type="button" className="hover-chip h-11 rounded-full border border-line px-4 font-semibold disabled:opacity-40" disabled={page >= pages} onClick={() => push({ ...query, page: page + 1 })}>Next</button>
      </nav>
      {canEdit && selected.length ? (
        <div className="sidebar-offset fixed inset-x-0 bottom-0 z-30 flex flex-wrap items-center gap-2 bg-ink px-[var(--page-pad-x)] py-3 text-sm text-paper transition-[left] duration-200 md:left-[var(--sidebar-width)]">
          <span className="font-semibold">{selected.length} selected</span>
          <select className="h-10 rounded-full bg-paper px-3 text-ink" aria-label="Assign owner" defaultValue="" onChange={(event) => run("owner", event.target.value)} disabled={pending}>
            <option value="" disabled>Assign owner</option>
            <option value="unassigned">Unassigned</option>
            {owners.map((owner) => <option key={owner.id} value={owner.id}>{owner.name}</option>)}
          </select>
          <select className="h-10 rounded-full bg-paper px-3 text-ink" aria-label="Add to team" defaultValue="" onChange={(event) => run("team", event.target.value)} disabled={pending}>
            <option value="" disabled>Add to team</option>
            {owners.map((owner) => <option key={owner.id} value={owner.id}>{owner.name}</option>)}
          </select>
          <select className="h-10 rounded-full bg-paper px-3 text-ink" aria-label="Outreach" defaultValue="" onChange={(event) => run("outreach", event.target.value)} disabled={pending}>
            <option value="" disabled>Outreach</option>
            {OUTREACH.map(([value, name]) => <option key={value} value={value}>{name}</option>)}
          </select>
          <button type="button" className="hover-chip h-10 rounded-full border border-paper/30 px-3" onClick={() => run("archive", "")}>Archive</button>
          <button type="button" className="hover-chip h-10 rounded-full border border-paper/30 px-3" onClick={() => setRejectOpen(true)}>Reject</button>
          <button type="button" className="ml-auto hover-link text-paper underline" onClick={() => setSelected([])}>Clear</button>
        </div>
      ) : null}
      {rejectOpen ? (
        <form className="fixed inset-x-0 bottom-16 z-40 mx-auto flex max-w-lg gap-2 rounded-2xl bg-card p-3 shadow-md" onSubmit={(event) => { event.preventDefault(); const reason = new FormData(event.currentTarget).get("reason"); run("reject", String(reason ?? "")); setRejectOpen(false); }}>
          <label className="flex-1 text-sm font-semibold">Reason
            <input name="reason" required minLength={3} className="mt-1 h-11 w-full rounded-xl border border-line px-3" />
          </label>
          <button type="submit" className="hover-chip self-end h-11 rounded-full bg-ink px-4 font-semibold text-paper">Reject</button>
        </form>
      ) : null}
    </div>
  );

  function run(action: "owner" | "team" | "outreach" | "archive" | "reject", value: string) {
    start(async () => {
      const result = await bulkUpdateOpportunities({ ids: selected.slice(0, 100), action, value: value === "unassigned" ? "" : value });
      if (!result) return;
      setMessage(result.message);
      if (result.ok) setSelected([]);
      router.refresh();
    });
  }
}

function rowIdentity(row: ListRow) {
  return opportunityIdentity({
    companyName: row.company_name,
    buyer: row.buyer,
    applicant: row.applicant,
    lpa: row.lpa,
    place: row.place,
    region: row.region,
    siteAddress: row.site_address,
    postcode: row.postcode,
  });
}

function SortHead({ label: text, sort, query, onSort }: { label: string; sort: ListSort; query: ListQuery; onSort: (sort: ListSort) => void }) {
  const active = query.sort === sort;
  return (
    <th className="max-w-0 overflow-hidden px-1.5 py-3 whitespace-nowrap" aria-sort={active ? (query.dir === "asc" ? "ascending" : "descending") : "none"}>
      <button type="button" className="hover-surface inline-flex max-w-full items-center gap-1 rounded-lg font-semibold" onClick={() => onSort(sort)}>
        <span className="truncate">{text}</span>
        {active ? (query.dir === "asc" ? <ChevronUp className="size-3 shrink-0" /> : <ChevronDown className="size-3 shrink-0" />) : null}
      </button>
    </th>
  );
}

function Priority({ value }: { value: string | null }) {
  if (value === "hot") return <span className="rounded-full bg-red px-2 py-0.5 text-xs font-semibold text-white">Hot</span>;
  if (value === "warm") return <span className="rounded-full border border-ink px-2 py-0.5 text-xs font-semibold">Warm</span>;
  return <span className="rounded-full border border-line px-2 py-0.5 text-xs text-grey">Cold</span>;
}

function moneyRange(low: number | null, high: number | null) {
  if (low == null && high == null) return "—";
  const format = (value: number) => new Intl.NumberFormat("en-GB", { style: "currency", currency: "GBP", maximumFractionDigits: 0, notation: value >= 1000 ? "compact" : "standard" }).format(value);
  const text = low != null && high != null && low !== high ? `${format(low)}–${format(high)}` : format(Number(high ?? low));
  return <span>{text} <span className="ml-1 rounded border border-dashed border-line px-1 text-[10px] text-grey">Estimate</span></span>;
}

function dateLabel(value: string | null) {
  if (!value) return "—";
  const date = new Date(value);
  if (!Number.isFinite(date.valueOf())) return "—";
  return new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" }).format(date);
}

function screenLine(row: ListRow, query: ListQuery) {
  if (query.screen === "rejected") {
    const yours = row.screen_override === "rejected" ? "Rejected by you" : "";
    return [yours, row.screen_reason?.trim() ?? ""].filter(Boolean).join(" · ");
  }
  if ((row.screen_status ?? "not_screened") === "not_screened") return "Not screened";
  return "";
}

function overdue(value: string | null) {
  if (!value) return false;
  return value.slice(0, 10) < new Date().toISOString().slice(0, 10);
}

function viewToQuery(id: string, current: ListQuery): ListQuery {
  const next: ListQuery = { ...current, page: 1, kind: [], projectStatus: [], priority: [], scoreMin: null, scoreMax: null, outreach: [], owner: [], contacts: "", region: [], discovered: "", discoveredFrom: "", discoveredTo: "", source: [], pipeline: "open", immediate: false, screen: "" };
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

function clearedFilters(query: ListQuery): ListQuery {
  return { ...query, kind: [], projectStatus: [], priority: [], scoreMin: null, scoreMax: null, outreach: [], owner: [], contacts: "", region: [], discovered: "", discoveredFrom: "", discoveredTo: "", source: [], pipeline: "open", immediate: false, screen: "" };
}

function filterChips(query: ListQuery, owners: { id: string; name: string }[]) {
  const chips: { label: string; clear: ListQuery }[] = [];
  for (const kind of query.kind) chips.push({ label: `Type: ${label(KINDS, kind)}`, clear: { ...query, kind: query.kind.filter((item) => item !== kind), page: 1 } });
  for (const status of query.projectStatus) chips.push({ label: label(STATUSES, status), clear: { ...query, projectStatus: query.projectStatus.filter((item) => item !== status), page: 1 } });
  for (const priority of query.priority) chips.push({ label: label([["hot", "Hot"], ["warm", "Warm"], ["cold", "Cold"]], priority), clear: { ...query, priority: query.priority.filter((item) => item !== priority), page: 1 } });
  if (query.scoreMin != null || query.scoreMax != null) chips.push({ label: `Score ${query.scoreMin ?? 0}–${query.scoreMax ?? 100}`, clear: { ...query, scoreMin: null, scoreMax: null, page: 1 } });
  for (const status of query.outreach) chips.push({ label: label(OUTREACH, status), clear: { ...query, outreach: query.outreach.filter((item) => item !== status), page: 1 } });
  for (const owner of query.owner) {
    const name = owner === "me" ? "Me" : owner === "unassigned" ? "Unassigned" : owners.find((item) => item.id === owner)?.name ?? "Owner";
    chips.push({ label: name, clear: { ...query, owner: query.owner.filter((item) => item !== owner), page: 1 } });
  }
  if (query.contacts) chips.push({ label: query.contacts === "has" ? "Has contacts" : "No contacts", clear: { ...query, contacts: "", page: 1 } });
  if (query.immediate) chips.push({ label: "Timing ≤ 90 days", clear: { ...query, immediate: false, page: 1 } });
  if (query.pipeline !== "open") chips.push({ label: query.pipeline, clear: { ...query, pipeline: "open", page: 1 } });
  if (query.screen === "rejected") chips.push({ label: "AI rejected", clear: { ...query, screen: "", page: 1 } });
  return chips;
}

function FilterFields({ query, owners, onChange }: { query: ListQuery; owners: { id: string; name: string }[]; onChange: (query: ListQuery) => void }) {
  return (
    <div className="space-y-4 text-sm">
      <CheckGroup title="Type" options={KINDS} selected={query.kind} onChange={(kind) => onChange({ ...query, kind })} />
      <CheckGroup title="Project status" options={STATUSES} selected={query.projectStatus} onChange={(projectStatus) => onChange({ ...query, projectStatus })} />
      <CheckGroup title="Priority" options={[["hot", "Hot"], ["warm", "Warm"], ["cold", "Cold"]]} selected={query.priority} onChange={(priority) => onChange({ ...query, priority })} />
      <label className="block font-semibold">Score
        <input type="range" min={0} max={100} value={query.scoreMin ?? 0} className="mt-2 w-full" onChange={(event) => onChange({ ...query, scoreMin: Number(event.target.value) })} />
      </label>
      <CheckGroup title="Outreach" options={OUTREACH} selected={query.outreach} onChange={(outreach) => onChange({ ...query, outreach })} />
      <CheckGroup title="Owner" options={[["unassigned", "Unassigned"], ["me", "Me"], ...owners.map((owner): [string, string] => [owner.id, owner.name])]} selected={query.owner} onChange={(owner) => onChange({ ...query, owner })} />
      <CheckGroup title="Contacts" options={[["has", "Has contacts"], ["none", "No contacts"]]} selected={query.contacts ? [query.contacts] : []} onChange={(values) => onChange({ ...query, contacts: (values.at(-1) as ListQuery["contacts"]) || "" })} />
      <CheckGroup title="Region" options={REGIONS.map((region) => [region, region] as const)} selected={query.region} onChange={(region) => onChange({ ...query, region })} />
      <CheckGroup title="Source" options={SOURCES} selected={query.source} onChange={(source) => onChange({ ...query, source })} />
      <CheckGroup title="Pipeline" options={[["open", "Open"], ["converted", "Converted"], ["rejected", "Rejected"], ["archived", "Archived"]]} selected={[query.pipeline]} onChange={(values) => onChange({ ...query, pipeline: (values.at(-1) as ListQuery["pipeline"]) || "open" })} />
      <CheckGroup title="Screening" options={[["rejected", "AI rejected"]]} selected={query.screen ? [query.screen] : []} onChange={(values) => onChange({ ...query, screen: values.includes("rejected") ? "rejected" : "" })} />
    </div>
  );
}

function CheckGroup({ title, options, selected, onChange }: { title: string; options: readonly (readonly [string, string])[]; selected: string[]; onChange: (values: string[]) => void }) {
  return (
    <fieldset>
      <legend className="font-semibold">{title}</legend>
      <div className="mt-2 flex flex-wrap gap-2">
        {options.map(([value, name]) => {
          const on = selected.includes(value);
          return (
            <button key={value} type="button" className={cn("hover-chip inline-flex h-8 items-center gap-1 rounded-full border px-2 text-xs", on ? "border-ink bg-hover" : "border-line")} aria-pressed={on} onClick={() => onChange(on ? selected.filter((item) => item !== value) : [...selected, value])}>
              {on ? <Check className="size-3" /> : null}
              {name}
            </button>
          );
        })}
      </div>
    </fieldset>
  );
}
