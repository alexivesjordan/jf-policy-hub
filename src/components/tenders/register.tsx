"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import { Download, Folder, Plus, Search, SlidersHorizontal } from "lucide-react";
import { filterQuery, type TenderFilters, type TenderSort } from "@/features/tenders/filters";
import { dateLabel, moneyLabel } from "@/features/tenders/format";
import { SOURCE_LABEL, STAGES, STAGE_LABEL } from "@/features/tenders/model";
import { deadlineBadge } from "@/features/tenders/reminders";
import type { TenderRecord } from "@/features/tenders/queries";
import { londonToday } from "@/features/tenders/dates";
import { Button } from "@/components/pulse/ui";
import { PersonChip, StagePill } from "@/components/tenders/stage-pill";
import { TenderForm } from "@/components/tenders/tender-form";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { cn } from "@/lib/utils";

const SORT_LABEL: Record<TenderSort, string> = {
  updated: "Last updated",
  name: "Tender name",
  buyer: "Buyer",
  stage: "Stage",
  assignee: "Assigned to",
  value: "Potential value",
  deadline: "Submission deadline",
  award: "Award date",
};

const COLUMNS: TenderSort[] = ["name", "buyer", "stage", "assignee", "value", "deadline", "award", "updated"];

export function TenderRegister({
  filters,
  rows,
  total,
  value,
  page,
  pages,
  owners,
  buyers,
  canEdit,
  userId,
  error,
}: {
  filters: TenderFilters;
  rows: TenderRecord[];
  total: number;
  value: number;
  page: number;
  pages: number;
  owners: { id: string; name: string }[];
  buyers: string[];
  canEdit: boolean;
  userId: string;
  error: string | null;
}) {
  const router = useRouter();
  const [createOpen, setCreateOpen] = useState(false);
  const [filtersOpen, setFiltersOpen] = useState(false);
  const today = londonToday();
  const query = useMemo(() => filterQuery(filters, userId).toString(), [filters, userId]);
  const filterCount = filters.stages.length + (filters.due ? 1 : 0) + (filters.source ? 1 : 0);

  function push(next: Partial<TenderFilters>) {
    const params = filterQuery({ ...filters, page: 1, ...next }, userId);
    const text = params.toString();
    router.push(text ? `/sales/tenders?${text}` : "/sales/tenders");
  }

  function sortBy(sort: TenderSort) {
    push({ sort, dir: filters.sort === sort && filters.dir === "desc" ? "asc" : "desc", page: filters.page });
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-col gap-2 lg:flex-row lg:items-center">
        <form className="relative min-w-0 flex-1" action="/sales/tenders">
          {hiddenFilters(filters, userId)}
          <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
          <input
            name="q"
            defaultValue={filters.q}
            placeholder="Search"
            aria-label="Search"
            className="h-11 w-full rounded-2xl border border-line bg-field pr-3 pl-9 text-sm"
          />
        </form>
        <label className="min-w-0 lg:w-56">
          <span className="sr-only">Assigned to</span>
          <select
            className="hover-card h-11 w-full rounded-2xl border border-line bg-field px-3 text-sm"
            aria-label="Assigned to"
            value={filters.assignee === userId ? "me" : filters.assignee}
            onChange={(event) => push({ assignee: event.target.value === "me" ? userId : event.target.value })}
          >
            <option value="">Assigned to anyone</option>
            <option value="me">Assigned to me</option>
            <option value="none">Unassigned</option>
            {owners.map((owner) => <option key={owner.id} value={owner.id}>{owner.name}</option>)}
          </select>
        </label>
        <Button type="button" variant="secondary" onClick={() => setFiltersOpen(true)}>
          <SlidersHorizontal className="size-4" aria-hidden="true" />
          Filters
          {filterCount ? <span className="inline-flex size-5 items-center justify-center rounded-full bg-primary text-xs text-primary-foreground">{filterCount}</span> : null}
        </Button>
        <a href={query ? `/sales/tenders/export?${query}` : "/sales/tenders/export"} className="hover-chip inline-flex h-11 items-center gap-2 rounded-full border border-line px-4 text-sm font-semibold" download>
          <Download className="size-4" aria-hidden="true" />
          Export ({total})
        </a>
        {canEdit ? (
          <Button type="button" onClick={() => setCreateOpen(true)}>
            <Plus className="size-4" aria-hidden="true" />
            Create
          </Button>
        ) : null}
      </div>
      <p className="text-sm text-muted-foreground">
        {total} {total === 1 ? "result" : "results"} · Total value {moneyLabel(value) || "£0"} · Sorted by {SORT_LABEL[filters.sort]}
      </p>
      {error ? <p role="alert" className="text-sm">{error}</p> : null}
      <div className="hidden overflow-x-auto rounded-2xl border border-line bg-card md:block">
        <table className="w-full text-left text-xs">
          <caption className="sr-only">Tenders</caption>
          <thead className="border-b border-line text-xs text-muted-foreground">
            <tr>
              {COLUMNS.map((sort) => (
                <th key={sort} className="px-3 py-2 font-semibold">
                  <button type="button" className="hover-link inline-flex min-h-11 items-center gap-1" onClick={() => sortBy(sort)}>
                    {SORT_LABEL[sort]}
                    {filters.sort === sort ? <span aria-hidden="true">{filters.dir === "asc" ? "↑" : "↓"}</span> : null}
                  </button>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={row.id} className="hover-row border-b border-line last:border-0">
                <td className="max-w-64 px-3 py-3 font-semibold"><Link href={`/sales/tenders/${row.id}`} className="hover-link line-clamp-2 underline">{row.name}</Link></td>
                <td className="max-w-40 truncate px-3 py-3">{row.buyer || "—"}</td>
                <td className="px-3 py-3"><StagePill stage={row.stage} /></td>
                <td className="max-w-40 px-3 py-3"><PersonChip name={row.assigneeName} /></td>
                <td className="whitespace-nowrap px-3 py-3 tabular-nums">{moneyLabel(row.potentialValue, row.currency) || "—"}</td>
                <td className="whitespace-nowrap px-3 py-3">
                  <Deadline day={row.submissionDeadline} stage={row.stage} today={today} />
                </td>
                <td className="whitespace-nowrap px-3 py-3">{dateLabel(row.awardDate) || "—"}</td>
                <td className="whitespace-nowrap px-3 py-3">{dateLabel(row.updatedAt) || "—"}</td>
              </tr>
            ))}
          </tbody>
        </table>
        {rows.length === 0 ? <Empty /> : null}
      </div>
      <ul className="space-y-3 md:hidden">
        {rows.map((row) => (
          <li key={row.id}>
            <Link href={`/sales/tenders/${row.id}`} className="hover-card block space-y-2 rounded-2xl border border-line bg-card p-4">
              <span className="line-clamp-2 block font-semibold">{row.name}</span>
              <span className="block text-sm text-muted-foreground">{row.buyer || "—"}</span>
              <StagePill stage={row.stage} />
              <span className="block text-sm"><PersonChip name={row.assigneeName} /></span>
              <span className="block text-sm tabular-nums">{moneyLabel(row.potentialValue, row.currency) || "—"} · <Deadline day={row.submissionDeadline} stage={row.stage} today={today} /></span>
            </Link>
          </li>
        ))}
        {rows.length === 0 ? <li className="rounded-2xl border border-line bg-card"><Empty /></li> : null}
      </ul>
      <nav className="flex items-center justify-between gap-3 text-sm" aria-label="Pages">
        <Link className={cn("hover-chip inline-flex h-11 items-center rounded-full border border-line px-4 font-semibold", page <= 1 && "opacity-40")} href={hrefFor(filters, userId, page - 1)} aria-disabled={page <= 1} onClick={(event) => { if (page <= 1) event.preventDefault(); }}>Previous</Link>
        <span className="font-mono">{page} / {pages}</span>
        <Link className={cn("hover-chip inline-flex h-11 items-center rounded-full border border-line px-4 font-semibold", page >= pages && "opacity-40")} href={hrefFor(filters, userId, page + 1)} aria-disabled={page >= pages} onClick={(event) => { if (page >= pages) event.preventDefault(); }}>Next</Link>
      </nav>
      {canEdit ? <TenderForm tender={null} owners={owners} buyers={buyers} open={createOpen} onOpenChange={setCreateOpen} /> : null}
      <FilterSheet key={`${filters.stages.join(",")}-${filters.due}-${filters.source}`} open={filtersOpen} onOpenChange={setFiltersOpen} filters={filters} onApply={push} />
    </div>
  );
}

function Deadline({ day, stage, today }: { day: string | null; stage: string; today: string }) {
  const badge = deadlineBadge(stage, day, today);
  return (
    <span className="inline-flex flex-wrap items-center gap-2">
      <span>{dateLabel(day) || "—"}</span>
      {badge === "due_soon" ? <span className="rounded-full bg-amber-100 px-2 py-0.5 text-xs font-semibold text-amber-950 dark:bg-amber-950 dark:text-amber-100">Due soon</span> : null}
      {badge === "overdue" ? <span className="rounded-full bg-rose-100 px-2 py-0.5 text-xs font-semibold text-rose-950 dark:bg-rose-950 dark:text-rose-100">Overdue</span> : null}
    </span>
  );
}

function Empty() {
  return (
    <div className="flex flex-col items-center gap-2 px-6 py-16 text-muted-foreground">
      <Folder className="size-8" aria-hidden="true" />
      <p className="text-sm">Nothing to show</p>
    </div>
  );
}

function hrefFor(filters: TenderFilters, userId: string, page: number) {
  const params = filterQuery({ ...filters, page }, userId);
  const text = params.toString();
  return text ? `/sales/tenders?${text}` : "/sales/tenders";
}

function hiddenFilters(filters: TenderFilters, userId: string) {
  const params = filterQuery({ ...filters, q: "", page: 1 }, userId);
  return [...params.entries()].filter(([key]) => key !== "q").map(([key, value]) => (
    <input key={key} type="hidden" name={key} value={value} />
  ));
}

function FilterSheet({
  open,
  onOpenChange,
  filters,
  onApply,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  filters: TenderFilters;
  onApply: (next: Partial<TenderFilters>) => void;
}) {
  const [stages, setStages] = useState(filters.stages);
  const [due, setDue] = useState(filters.due);
  const [source, setSource] = useState(filters.source);

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent side="right" className="w-[min(100%,24rem)] bg-card">
        <SheetHeader>
          <SheetTitle>Filters</SheetTitle>
          <SheetDescription className="sr-only">Filters</SheetDescription>
        </SheetHeader>
        <form
          className="flex flex-1 flex-col gap-5 px-4 pb-6"
          onSubmit={(event) => {
            event.preventDefault();
            onApply({ stages, due, source });
            onOpenChange(false);
          }}
        >
          <fieldset className="space-y-2">
            <legend className="text-sm font-semibold">Stage</legend>
            {STAGES.map((stage) => (
              <label key={stage} className="hover-surface flex min-h-11 items-center gap-2 rounded-xl px-2 text-sm">
                <input
                  type="checkbox"
                  checked={stages.includes(stage)}
                  onChange={(event) => setStages((current) => event.target.checked ? [...current, stage] : current.filter((item) => item !== stage))}
                />
                {STAGE_LABEL[stage]}
              </label>
            ))}
          </fieldset>
          <label className="hover-surface flex min-h-11 items-center gap-2 rounded-xl px-2 text-sm font-semibold">
            <input type="checkbox" checked={due} onChange={(event) => setDue(event.target.checked)} />
            Due soon
          </label>
          <label className="block space-y-1.5 text-sm font-semibold">
            Source
            <select className="hover-card h-11 w-full rounded-2xl border border-line bg-field px-3 font-normal" value={source} onChange={(event) => setSource(event.target.value as TenderFilters["source"])}>
              <option value="">Any</option>
              <option value="manual">{SOURCE_LABEL.manual}</option>
              <option value="radar">{SOURCE_LABEL.radar}</option>
              <option value="portal">{SOURCE_LABEL.portal}</option>
            </select>
          </label>
          <div className="mt-auto flex gap-2">
            <Button type="button" variant="secondary" onClick={() => { setStages([]); setDue(false); setSource(""); onApply({ stages: [], due: false, source: "" }); onOpenChange(false); }}>Clear</Button>
            <Button type="submit">Apply</Button>
          </div>
        </form>
      </SheetContent>
    </Sheet>
  );
}
