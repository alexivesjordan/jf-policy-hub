"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { Filter, Search } from "lucide-react";
import type { FabQuote } from "@/features/fabrications/model";
import { categoryLabel } from "@/lib/fabrications/types";

export function QuoteList({ quotes }: { quotes: FabQuote[] }) {
  const [q, setQ] = useState("");
  const [status, setStatus] = useState("");
  const rows = useMemo(() => quotes.filter((quote) => {
    const hay = `${quote.quote_number} ${quote.customer_name} ${quote.description}`.toLowerCase();
    return hay.includes(q.toLowerCase()) && (!status || quote.status === status);
  }), [quotes, q, status]);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-3">
        <label className="relative min-w-56 flex-1">
          <span className="sr-only">Search</span>
          <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-grey" />
          <input value={q} onChange={(event) => setQ(event.target.value)} placeholder="Search" className="h-11 w-full rounded-full border border-line bg-field pr-3 pl-9 text-sm" />
        </label>
        <label className="inline-flex h-11 items-center gap-2 rounded-full border border-line bg-card px-4 text-sm font-semibold">
          <Filter className="size-4" />
          <select value={status} onChange={(event) => setStatus(event.target.value)} className="bg-transparent">
            <option value="">Filter</option>
            <option value="draft">Draft</option>
            <option value="sent">Sent</option>
            <option value="approved">Approved</option>
            <option value="converted">Converted</option>
          </select>
        </label>
        <p className="ml-auto text-sm text-grey">{rows.length} {rows.length === 1 ? "quote" : "quotes"}</p>
      </div>
      <div className="overflow-x-auto rounded-3xl border border-line bg-card">
        <table className="w-full text-left text-sm">
          <thead>
            <tr className="border-b border-line text-xs text-grey">
              <th className="px-5 py-3 font-medium">Quote</th>
              <th className="px-5 py-3 font-medium">Customer</th>
              <th className="px-5 py-3 font-medium">Category</th>
              <th className="px-5 py-3 font-medium">Status</th>
              <th className="px-5 py-3 font-medium">Total inc VAT</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((quote) => (
              <tr key={quote.id} className="hover-row border-b border-line">
                <td className="px-5 py-4"><Link href={`/fabrications/quotes/${quote.id}`} className="font-semibold">{quote.quote_number}</Link></td>
                <td className="px-5 py-4">{quote.customer_name}</td>
                <td className="px-5 py-4">{categoryLabel(quote.category)}</td>
                <td className="px-5 py-4"><span className="rounded-full bg-red/10 px-2 py-1 text-xs font-semibold text-red">{quote.status}</span></td>
                <td className="px-5 py-4">£{Number((quote.totals as { totalIncVat?: number }).totalIncVat ?? 0).toFixed(2)}</td>
              </tr>
            ))}
          </tbody>
        </table>
        {rows.length === 0 ? <p className="px-5 py-8 text-sm text-grey">No quotes</p> : null}
      </div>
    </div>
  );
}
