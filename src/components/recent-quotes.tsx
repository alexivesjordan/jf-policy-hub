import Link from "next/link";
import type { RecentQuote } from "@/lib/installs/recent-quotes";

function pounds(value: number) {
  return new Intl.NumberFormat("en-GB", { style: "currency", currency: "GBP" }).format(value);
}

export function RecentQuotes({ rows, error }: { rows: RecentQuote[]; error: string | null }) {
  return (
    <section className="rounded-3xl border border-line bg-card px-4 py-4">
      <h2 className="text-sm font-semibold">Recent quotes</h2>
      {error ? <p className="mt-3 text-sm">{error}</p> : null}
      {!error && rows.length === 0 ? <p className="mt-3 text-sm text-grey">None</p> : null}
      {rows.length > 0 ? (
        <ul className="mt-2 divide-y divide-line">
          {rows.map((row) => (
            <li key={row.id}>
              <Link href={`/sales/quote?order=${encodeURIComponent(row.orderNumber)}`} className="flex items-baseline justify-between gap-3 py-2 text-sm hover:underline">
                <span className="min-w-0 truncate">
                  <span className="font-semibold">{row.orderNumber}</span>
                  {row.customerName ? <span className="text-grey"> · {row.customerName}</span> : null}
                </span>
                <span className="shrink-0 text-grey">
                  {row.installPrice == null ? "" : pounds(row.installPrice)}
                  {row.booked ? " · Booked" : ""}
                </span>
              </Link>
            </li>
          ))}
        </ul>
      ) : null}
    </section>
  );
}
