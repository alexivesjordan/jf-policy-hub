import type { FitKitQuote } from "@/lib/pricer/rate-card";

function money(value: number) {
  return new Intl.NumberFormat("en-GB", { style: "currency", currency: "GBP" }).format(value);
}

function qty(value: number) {
  return new Intl.NumberFormat("en-GB", { maximumFractionDigits: 2 }).format(value);
}

export function RateCardPanel({ card }: { card: FitKitQuote }) {
  return (
    <section className="rounded-3xl border border-line bg-card px-6 py-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.18em] text-muted-foreground">Install quote</p>
          <h2 className="mt-2 font-sans text-3xl font-semibold tracking-tight">Rate card</h2>
        </div>
        <div className="flex flex-wrap gap-2">
          <span className="inline-flex rounded-full border border-line px-3 py-1 text-[11px] font-semibold uppercase tracking-wide">{card.tier === "upper" ? "Upper floor" : "Ground floor"}</span>
          {card.unmapped.length > 0 ? <span className="inline-flex rounded-full bg-red px-3 py-1 text-[11px] font-semibold uppercase tracking-wide text-white">Unmapped items</span> : null}
          {!card.verifiedDistance ? <span className="inline-flex rounded-full bg-red px-3 py-1 text-[11px] font-semibold uppercase tracking-wide text-white">Unverified postcode</span> : null}
        </div>
      </div>
      <div className="mt-5 overflow-x-auto">
        <table className="w-full min-w-[32rem] text-sm">
          <thead>
            <tr className="border-b border-line text-left text-[11px] font-semibold uppercase tracking-wide text-grey">
              <th className="py-2 pr-3 font-semibold">Category</th>
              <th className="py-2 pr-3 font-semibold">Qty</th>
              <th className="py-2 pr-3 font-semibold">Rate</th>
              <th className="py-2 text-right font-semibold">Total</th>
            </tr>
          </thead>
          <tbody>
            {card.groups.map((group) => (
              <tr key={group.categoryId} className="border-b border-line">
                <td className="py-3 pr-3">
                  <span className="font-semibold">{group.category}</span>
                  {group.unmapped ? <span className="ml-2 inline-flex rounded-full bg-red px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-white">Unmapped</span> : null}
                </td>
                <td className="py-3 pr-3 tabular-nums">{qty(group.qty)}</td>
                <td className="py-3 pr-3 tabular-nums">{money(group.unitRate)}</td>
                <td className="py-3 text-right font-semibold tabular-nums">{money(group.lineTotal)}</td>
              </tr>
            ))}
            {card.extras.map((extra) => (
              <tr key={extra.id} className="border-b border-line">
                <td className="py-3 pr-3 font-semibold" colSpan={3}>{extra.label}</td>
                <td className="py-3 text-right font-semibold tabular-nums">{money(extra.amount)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="mt-5 flex flex-wrap items-end justify-between gap-4">
        <p className="font-sans text-sm font-semibold">
          {card.verifiedDistance && card.miles != null ? `${card.miles} miles` : "Distance unverified"}
          {card.crew ? ` · ${card.crew} crew` : ""}
          {` · ${card.installDays} ${card.installDays === 1 ? "day" : "days"}`}
        </p>
        <p className="font-sans text-4xl font-semibold tracking-tight">{money(card.total)}</p>
      </div>
    </section>
  );
}
