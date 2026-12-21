import { PageHeader } from "@/components/pulse/page-header";
import { emptyPanelClass, searchPillClass, tableHeadCellClass, tableHeadRowClass, tableScrollClass } from "@/components/pulse/list-chrome";
import { TextLink } from "@/components/pulse/ui";
import { countryName } from "@/features/logistics/commercial-invoice/rules";
import { createClient } from "@/lib/supabase/server";

export const metadata = { title: "Search Commercial Invoices" };

type SearchRow = {
  id: string;
  number: string;
  revision: number;
  issuedAt: string;
  customer: string;
  destination: string;
  issuedBy: string;
  orders: string[];
};

function isoDay(value: string | undefined) {
  return value && /^\d{4}-\d{2}-\d{2}$/.test(value) ? value : "";
}

function rowsFrom(data: unknown): SearchRow[] {
  if (!Array.isArray(data)) return [];
  return data.flatMap((item) => {
    if (!item || typeof item !== "object") return [];
    const row = item as Partial<SearchRow>;
    if (typeof row.id !== "string" || typeof row.number !== "string") return [];
    return [{
      id: row.id,
      number: row.number,
      revision: typeof row.revision === "number" ? row.revision : 1,
      issuedAt: typeof row.issuedAt === "string" ? row.issuedAt : "",
      customer: typeof row.customer === "string" ? row.customer : "",
      destination: typeof row.destination === "string" ? row.destination : "",
      issuedBy: typeof row.issuedBy === "string" ? row.issuedBy : "",
      orders: Array.isArray(row.orders) ? row.orders.filter((order): order is string => typeof order === "string") : [],
    }];
  });
}

function issuedOn(value: string) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  return new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/London", dateStyle: "medium" }).format(date);
}

export default async function SearchCommercialInvoicesPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; from?: string; to?: string }>;
}) {
  const params = await searchParams;
  const q = (params.q ?? "").slice(0, 80);
  const from = isoDay(params.from);
  const to = isoDay(params.to);
  const supabase = await createClient();
  const result = await supabase.rpc("logistics_search_commercial_invoices", {
    p_query: q,
    p_from: from || null,
    p_to: to || null,
  });
  const rows = rowsFrom(result.data);
  const message = result.error ? "Commercial invoices could not be searched." : "";

  return (
    <div className="min-w-0 space-y-6">
      <PageHeader
        eyebrow="Pulse Logistics"
        title="Search Commercial Invoices"
        actions={<TextLink href="/logistics/commercial-invoices" variant="secondary">Generate</TextLink>}
      />
      <form className="flex flex-wrap items-center gap-3" action="/logistics/commercial-invoices/search">
        <label className="relative min-w-56 flex-1">
          <span className="sr-only">Search</span>
          <input name="q" defaultValue={q} placeholder="Search" className={`${searchPillClass} pl-4`} />
        </label>
        <label className="text-sm">
          <span className="sr-only">From</span>
          <input type="date" name="from" defaultValue={from} aria-label="From" className="hover-surface h-11 rounded-full border border-line bg-card px-3" />
        </label>
        <label className="text-sm">
          <span className="sr-only">To</span>
          <input type="date" name="to" defaultValue={to} aria-label="To" className="hover-surface h-11 rounded-full border border-line bg-card px-3" />
        </label>
        <button type="submit" className="hover-chip inline-flex h-11 items-center rounded-full bg-primary px-4 text-sm font-semibold text-primary-foreground">Search</button>
        <p className="ml-auto text-sm text-grey">{rows.length} {rows.length === 1 ? "invoice" : "invoices"}</p>
      </form>
      {message ? <p role="alert" className="font-semibold">{message}</p> : null}
      {rows.length === 0 && !message ? <p className={emptyPanelClass}>No invoices</p> : null}
      {rows.length ? (
        <>
          <div className={`hidden md:block ${tableScrollClass}`}>
            <table className="w-full text-left text-sm">
              <thead>
                <tr className={tableHeadRowClass}>
                  <th className={tableHeadCellClass}>CI number</th>
                  <th className={tableHeadCellClass}>Order</th>
                  <th className={tableHeadCellClass}>Customer</th>
                  <th className={tableHeadCellClass}>Destination</th>
                  <th className={tableHeadCellClass}>Date</th>
                  <th className={tableHeadCellClass}>Issued by</th>
                  <th className={tableHeadCellClass}>Revision</th>
                  <th className={tableHeadCellClass}>Actions</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((row) => (
                  <tr key={row.id} className="hover-row border-b border-line last:border-0">
                    <td className="px-4 py-4 font-semibold">{row.number}</td>
                    <td className="px-4 py-4">{row.orders.join(", ")}</td>
                    <td className="px-4 py-4">{row.customer}</td>
                    <td className="px-4 py-4">{row.destination ? countryName(row.destination) : ""}</td>
                    <td className="px-4 py-4">{issuedOn(row.issuedAt)}</td>
                    <td className="px-4 py-4">{row.issuedBy}</td>
                    <td className="px-4 py-4">{row.revision > 1 ? `R${row.revision}` : "1"}</td>
                    <td className="px-4 py-4">
                      <div className="flex flex-wrap gap-2">
                        <a className="hover-link font-semibold underline" href={`/api/logistics/commercial-invoices/${row.id}`} target="_blank" rel="noreferrer">View</a>
                        <a className="hover-link font-semibold underline" href={`/api/logistics/commercial-invoices/${row.id}`} download>Reprint</a>
                        <a className="hover-link font-semibold underline" href={`/logistics/commercial-invoices?from=${row.id}`}>Regenerate</a>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <ul className="space-y-3 md:hidden">
            {rows.map((row) => (
              <li key={row.id} className="rounded-3xl border border-line bg-card px-4 py-4">
                <p className="font-semibold">{row.number}</p>
                <p className="mt-1 text-sm text-grey">{[row.orders.join(", "), row.customer, row.destination ? countryName(row.destination) : "", issuedOn(row.issuedAt)].filter(Boolean).join(" · ")}</p>
                <div className="mt-3 flex flex-wrap gap-3 text-sm font-semibold">
                  <a className="hover-link underline" href={`/api/logistics/commercial-invoices/${row.id}`} target="_blank" rel="noreferrer">View</a>
                  <a className="hover-link underline" href={`/api/logistics/commercial-invoices/${row.id}`} download>Reprint</a>
                  <a className="hover-link underline" href={`/logistics/commercial-invoices?from=${row.id}`}>Regenerate</a>
                </div>
              </li>
            ))}
          </ul>
        </>
      ) : null}
    </div>
  );
}
