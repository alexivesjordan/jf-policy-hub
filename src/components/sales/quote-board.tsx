"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { useActionState } from "react";
import { ChevronDown, ChevronUp, Filter, Search, X } from "lucide-react";
import { PriceQuoteForm } from "@/components/price-quote-form";
import { Banner, Button, Field, Input } from "@/components/pulse/ui";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { priceServiceQuote } from "@/features/sales/service-actions";
import { quoteCreateDestination, quoteCreateKind, quoteCreateLabel, QUOTE_CREATE_KINDS, type QuoteCreateKind } from "@/features/sales/quote-create";
import {
  QUOTE_LIST_STATUSES,
  QUOTE_TYPES,
  activeQuoteFilterCount,
  quoteListHref,
  quoteListParams,
  quoteStatusLabel,
  quoteTypeLabel,
  type QuoteListQuery,
  type QuoteListRow,
  type QuoteSort,
} from "@/features/sales/quote-list";
import { cn } from "@/lib/utils";

export function QuoteBoard({
  query,
  rows,
  total,
  page,
  pages,
  assignees,
  cin7Connected,
  repName,
  longCarryThresholdM,
  initialOrder = "",
}: {
  query: QuoteListQuery;
  rows: QuoteListRow[];
  total: number;
  page: number;
  pages: number;
  assignees: { id: string; name: string }[];
  cin7Connected: boolean;
  repName: string;
  longCarryThresholdM: number;
  initialOrder?: string;
}) {
  const router = useRouter();
  const [createKind, setCreateKind] = useState<QuoteCreateKind | null>(initialOrder ? "install" : null);
  const filters = activeQuoteFilterCount(query);
  const chips = useMemo(() => filterChips(query, assignees), [query, assignees]);

  function push(next: QuoteListQuery) {
    const params = quoteListParams(next);
    router.push(params.size ? `/sales/quotes?${params}` : "/sales/quotes");
  }

  return (
    <div className="space-y-4">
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
            <div className="space-y-4 text-sm">
              <CheckGroup title="Quote type" options={QUOTE_TYPES} selected={query.kind} onChange={(kind) => push({ ...query, kind, page: 1 })} />
              <CheckGroup title="Status" options={QUOTE_LIST_STATUSES} selected={query.status} onChange={(status) => push({ ...query, status, page: 1 })} />
              <CheckGroup title="Assigned to" options={[["me", "Me"], ...assignees.map((person): [string, string] => [person.id, person.name])]} selected={query.assignee} onChange={(assignee) => push({ ...query, assignee, page: 1 })} />
              <label className="block font-semibold">From
                <input type="date" className="hover-surface mt-1 h-11 w-full rounded-2xl border border-line bg-field px-3" value={query.from} onChange={(event) => push({ ...query, from: event.target.value, page: 1 })} />
              </label>
              <label className="block font-semibold">To
                <input type="date" className="hover-surface mt-1 h-11 w-full rounded-2xl border border-line bg-field px-3" value={query.to} onChange={(event) => push({ ...query, to: event.target.value, page: 1 })} />
              </label>
            </div>
          </PopoverContent>
        </Popover>
        <p className="ml-auto text-sm text-grey">{total} {total === 1 ? "quote" : "quotes"}</p>
        <label className="text-sm">
          <span className="sr-only">Per page</span>
          <select
            className="hover-surface h-11 rounded-full border border-line bg-card px-3"
            value={query.size}
            onChange={(event) => {
              const size = Number(event.target.value);
              document.cookie = `quote_size=${size}; Path=/; Max-Age=31536000; SameSite=Lax`;
              push({ ...query, size, page: 1 });
            }}
          >
            {[20, 50, 100].map((size) => <option key={size} value={size}>{size} / page</option>)}
          </select>
        </label>
        <Popover>
          <PopoverTrigger className="inline-flex h-11 items-center gap-2 rounded-full bg-red px-4 text-sm font-semibold text-white hover:bg-red-deep">
            Create
            <ChevronDown className="size-4" aria-hidden="true" />
          </PopoverTrigger>
          <PopoverContent align="end" className="w-72 p-2">
            <ul>
              {QUOTE_CREATE_KINDS.map(([id, label]) => (
                <li key={id}>
                  <button type="button" className="hover-surface flex min-h-11 w-full items-center rounded-xl px-3 text-left text-sm font-semibold" onClick={() => setCreateKind(quoteCreateKind(id))}>
                    {label}
                  </button>
                </li>
              ))}
            </ul>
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
          <button type="button" className="hover-link text-xs font-semibold underline" onClick={() => push({ ...query, status: [], assignee: [], kind: [], from: "", to: "", page: 1 })}>Clear all</button>
        </div>
      ) : null}
      <div className="hidden overflow-x-auto rounded-3xl border border-line bg-card md:block">
        <table className="w-full table-fixed text-left text-xs">
          <thead>
            <tr className="border-b border-line text-xs text-grey">
              <SortHead label="Order Number" sort="order_number" query={query} onSort={(sort) => push({ ...query, ...nextSort(query, sort) })} />
              <SortHead label="Customer Name" sort="customer_name" query={query} onSort={(sort) => push({ ...query, ...nextSort(query, sort) })} />
              <SortHead label="Quote type" sort="quote_type" query={query} onSort={(sort) => push({ ...query, ...nextSort(query, sort) })} />
              <SortHead label="Order Value" sort="order_value" query={query} onSort={(sort) => push({ ...query, ...nextSort(query, sort) })} />
              <SortHead label="Install Price" sort="install_price" query={query} onSort={(sort) => push({ ...query, ...nextSort(query, sort) })} />
              <SortHead label="Order Weight" sort="order_weight" query={query} onSort={(sort) => push({ ...query, ...nextSort(query, sort) })} />
              <SortHead label="Create Date" sort="created_at" query={query} onSort={(sort) => push({ ...query, ...nextSort(query, sort) })} />
              <SortHead label="Status" sort="status" query={query} onSort={(sort) => push({ ...query, ...nextSort(query, sort) })} />
              <SortHead label="Assigned To" sort="assignee_name" query={query} onSort={(sort) => push({ ...query, ...nextSort(query, sort) })} />
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={row.id} className="hover-row border-b border-line">
                <td className="max-w-0 overflow-hidden px-2 py-3">
                  <Link href={quoteListHref(row)} className="hover-surface block truncate rounded-xl px-1 py-1 font-semibold">{row.orderNumber}</Link>
                </td>
                <td className="max-w-0 overflow-hidden px-2 py-3"><span className="block truncate">{row.customerName || "—"}</span></td>
                <td className="px-2 py-3 align-top whitespace-normal">{quoteTypeLabel(row.kind)}</td>
                <td className="max-w-0 overflow-hidden whitespace-nowrap px-2 py-3">{money(row.orderValue)}</td>
                <td className="max-w-0 overflow-hidden whitespace-nowrap px-2 py-3">{money(row.installPrice)}</td>
                <td className="max-w-0 overflow-hidden whitespace-nowrap px-2 py-3">{weight(row.orderWeight)}</td>
                <td className="max-w-0 overflow-hidden whitespace-nowrap px-2 py-3">{dateLabel(row.createdAt)}</td>
                <td className="px-2 py-3">{quoteStatusLabel(row.status)}</td>
                <td className="max-w-0 overflow-hidden px-2 py-3"><span className="block truncate">{row.assigneeName || "—"}</span></td>
              </tr>
            ))}
          </tbody>
        </table>
        {rows.length === 0 ? <p className="p-5 text-sm text-grey">None yet</p> : null}
      </div>
      <ul className="space-y-3 md:hidden">
        {rows.map((row) => (
          <li key={row.id}>
            <Link href={quoteListHref(row)} className="hover-card block rounded-3xl border border-line bg-card p-4">
              <span className="font-semibold">{row.orderNumber}</span>
              <span className="mt-1 block text-sm">{row.customerName || "—"}</span>
              <span className="mt-2 block text-sm text-grey">{quoteTypeLabel(row.kind)} · {quoteStatusLabel(row.status)} · {row.assigneeName || "—"}</span>
            </Link>
          </li>
        ))}
        {rows.length === 0 ? <li className="text-sm text-grey">None yet</li> : null}
      </ul>
      <nav className="flex flex-wrap items-center justify-between gap-3 text-sm" aria-label="Pagination">
        <button type="button" className="hover-chip h-11 rounded-full border border-line px-4 font-semibold disabled:opacity-40" disabled={page <= 1} onClick={() => push({ ...query, page: page - 1 })}>Prev</button>
        <span className="font-mono">{page} / {pages}</span>
        <button type="button" className="hover-chip h-11 rounded-full border border-line px-4 font-semibold disabled:opacity-40" disabled={page >= pages} onClick={() => push({ ...query, page: page + 1 })}>Next</button>
      </nav>
      <Dialog open={createKind != null} onOpenChange={(open) => { if (!open) setCreateKind(null); }}>
        <DialogContent className="max-h-[min(92vh,52rem)] overflow-y-auto sm:max-w-3xl">
          <DialogHeader>
            <DialogTitle className="font-display text-2xl">{createKind ? quoteCreateLabel(createKind) : "Create"}</DialogTitle>
          </DialogHeader>
          {createKind === "ppm" ? (
            <PpmQuoteForm cin7Connected={cin7Connected} onCreated={(id) => { setCreateKind(null); router.push(quoteCreateDestination({ ok: true, quoteId: id }) ?? "/sales/quotes"); }} />
          ) : createKind ? (
            <PriceQuoteForm
              cin7Connected={cin7Connected}
              initialOrder={initialOrder}
              repName={repName}
              longCarryThresholdM={longCarryThresholdM}
              presentation="modal"
              serviceIncluded={createKind === "combined"}
              onCreated={(id) => { setCreateKind(null); router.push(quoteCreateDestination({ ok: true, quoteId: id }) ?? "/sales/quotes"); }}
            />
          ) : null}
        </DialogContent>
      </Dialog>
    </div>
  );
}

function PpmQuoteForm({ cin7Connected, onCreated }: { cin7Connected: boolean; onCreated: (id: string) => void }) {
  const [priced, price, pricing] = useActionState(priceServiceQuote, null);
  useEffect(() => {
    const id = priced?.service?.id;
    if (priced?.ok && id) onCreated(id);
  }, [onCreated, priced]);
  if (pricing) {
    return (
      <div role="status" className="flex flex-col items-center gap-3 py-16">
        <span className="size-8 animate-spin rounded-full border-2 border-line border-t-ink" />
        <p className="font-display text-3xl">Generating</p>
      </div>
    );
  }
  return (
    <form action={price} className="space-y-4">
      <Field label="Order number">
        <Input name="quoteNumber" placeholder={cin7Connected ? "SO-00490" : "EXAMPLE-00490"} />
      </Field>
      <Field label="Or upload the quote PDF">
        <input name="quotePdf" type="file" accept="application/pdf,.pdf" className="hover-surface block w-full text-sm" />
      </Field>
      {priced && !priced.ok ? <Banner tone="error">{priced.message}</Banner> : null}
      <Button type="submit">PPM & Warranty Quote</Button>
    </form>
  );
}

function SortHead({ label, sort, query, onSort }: { label: string; sort: QuoteSort; query: QuoteListQuery; onSort: (sort: QuoteSort) => void }) {
  const active = query.sort === sort;
  return (
    <th className="max-w-0 overflow-hidden px-2 py-3 whitespace-nowrap" aria-sort={active ? (query.dir === "asc" ? "ascending" : "descending") : "none"}>
      <button type="button" className="hover-surface inline-flex max-w-full items-center gap-1 rounded-lg font-semibold" onClick={() => onSort(sort)}>
        <span className="truncate">{label}</span>
        {active ? (query.dir === "asc" ? <ChevronUp className="size-3 shrink-0" /> : <ChevronDown className="size-3 shrink-0" />) : null}
      </button>
    </th>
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
            <button key={value} type="button" className={cn("hover-chip inline-flex h-8 items-center rounded-full border px-2 text-xs", on ? "border-ink bg-hover" : "border-line")} aria-pressed={on} onClick={() => onChange(on ? selected.filter((item) => item !== value) : [...selected, value])}>
              {name}
            </button>
          );
        })}
      </div>
    </fieldset>
  );
}

function nextSort(query: QuoteListQuery, sort: QuoteSort): Pick<QuoteListQuery, "sort" | "dir" | "page"> {
  if (query.sort !== sort) return { sort, dir: sort === "created_at" ? "desc" : "asc", page: 1 };
  return { sort, dir: query.dir === "asc" ? "desc" : "asc", page: 1 };
}

function filterChips(query: QuoteListQuery, assignees: { id: string; name: string }[]) {
  const chips: { label: string; clear: QuoteListQuery }[] = [];
  for (const status of query.status) {
    chips.push({ label: quoteStatusLabel(status), clear: { ...query, status: query.status.filter((item) => item !== status), page: 1 } });
  }
  for (const kind of query.kind) {
    chips.push({ label: quoteTypeLabel(kind), clear: { ...query, kind: query.kind.filter((item) => item !== kind), page: 1 } });
  }
  for (const assignee of query.assignee) {
    const name = assignee === "me" ? "Me" : assignees.find((item) => item.id === assignee)?.name ?? "Assigned";
    chips.push({ label: name, clear: { ...query, assignee: query.assignee.filter((item) => item !== assignee), page: 1 } });
  }
  if (query.from) chips.push({ label: `From ${query.from}`, clear: { ...query, from: "", page: 1 } });
  if (query.to) chips.push({ label: `To ${query.to}`, clear: { ...query, to: "", page: 1 } });
  return chips;
}

function money(value: number | null) {
  if (value == null) return "—";
  return new Intl.NumberFormat("en-GB", { style: "currency", currency: "GBP" }).format(value);
}

function weight(value: number | null) {
  if (value == null) return "—";
  const rounded = Math.round(value * 10) / 10;
  return `${Number.isInteger(rounded) ? rounded : rounded.toFixed(1)} kg`;
}

function dateLabel(value: string) {
  const date = new Date(value);
  if (!Number.isFinite(date.valueOf())) return "—";
  return new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" }).format(date);
}
