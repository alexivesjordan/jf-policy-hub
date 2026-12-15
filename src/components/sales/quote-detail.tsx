"use client";

import { BookInstallDialog } from "@/components/book-install-dialog";
import { SavedAccess } from "@/components/quote-access";
import { money } from "@/components/install-sales-view";
import { completeAccessAnswers } from "@/lib/installs/access-answers";
import { kitForAccess } from "@/lib/installs/access-kit";
import { quoteStatusLabel } from "@/features/sales/quote-list";
import type { QuoteDetail } from "@/features/sales/quote-queries";

const WARRANTY = [
  ["annual", "Annual maintenance"],
  ["twice", "Twice-yearly maintenance"],
  ["extension", "5-year parts warranty"],
  ["annualBundle", "Year 1 bundle · annual maintenance"],
  ["twiceBundle", "Year 1 bundle · twice-yearly maintenance"],
] as const;

export function QuoteDetailView({
  quote,
  longCarryThresholdM,
}: {
  quote: QuoteDetail;
  longCarryThresholdM: number;
}) {
  const access = completeAccessAnswers(quote.access);
  const kit = access ? kitForAccess(access, longCarryThresholdM) : [];
  const warrantyRows = pricedWarranty(quote);
  return (
    <div className="space-y-6">
      <section className="rounded-3xl border border-line bg-card px-6 py-6">
        <p className="text-sm text-grey">Order {quote.orderNumber || "—"}</p>
        <h1 className="font-display mt-1 text-3xl">{quote.customerName || "Quote"}</h1>
        <p className="mt-2 font-sans text-sm font-semibold">{quoteStatusLabel(quote.status)}</p>
        <dl className="mt-4 divide-y divide-border text-sm">
          <Row label="Order value" value={money(quote.orderValue)} />
          <Row label="Install price" value={quote.kind === "ppm" || quote.installPrice == null ? "—" : money(quote.installPrice)} />
          <Row label="Order weight" value={quote.orderWeight == null ? "—" : `${quote.orderWeight} kg`} />
          <Row label="Assigned to" value={quote.assigneeName || "—"} />
          {quote.siteAddress ? <Row label="Site" value={quote.siteAddress} /> : null}
          {warrantyRows.map((row) => <Row key={row.label} label={row.label} value={money(row.amount)} />)}
        </dl>
        {quote.kind !== "ppm" && quote.canBook ? (
          <div className="mt-4">
            <BookInstallDialog
              quoteId={quote.id}
              contactEmail={quote.contactEmail}
              missingCin7Email={false}
              warranty={serviceWarranty(quote)}
              installDays={quote.installDays}
              localSite={quote.localSite}
            />
          </div>
        ) : null}
        {quote.kind !== "ppm" && !quote.canBook ? <p className="mt-4 text-sm">You cannot book that quote.</p> : null}
      </section>
      {access ? <SavedAccess answers={access} kit={kit} /> : null}
    </div>
  );
}

function pricedWarranty(quote: QuoteDetail) {
  const site = quote.serviceSites[0]?.prices;
  const source = site
    ? [
        ["Annual maintenance", site.annualPm],
        ["Twice-yearly maintenance", site.twiceYearlyPm],
        ["5-year parts warranty", site.extendedWarrantyOneOff],
        ["Year 1 bundle · annual maintenance", site.annualBundleYear1],
        ["Year 1 bundle · twice-yearly maintenance", site.twiceBundleYear1],
      ] as const
    : WARRANTY.map(([key, label]) => [label, quote.warranty?.[key] ?? null] as const);
  return source.flatMap(([label, amount]) => (amount == null ? [] : [{ label, amount }]));
}

function serviceWarranty(quote: QuoteDetail) {
  const prices = quote.serviceSites[0]?.prices;
  if (prices) {
    return {
      annualPm: prices.annualPm ?? 0,
      twiceYearlyPm: prices.twiceYearlyPm ?? 0,
      extendedWarrantyOneOff: prices.extendedWarrantyOneOff ?? 0,
      annualBundleYear1: prices.annualBundleYear1,
      twiceBundleYear1: prices.twiceBundleYear1,
    };
  }
  if (!quote.warranty) return null;
  return {
    annualPm: quote.warranty.annual ?? 0,
    twiceYearlyPm: quote.warranty.twice ?? 0,
    extendedWarrantyOneOff: quote.warranty.extension ?? 0,
    annualBundleYear1: quote.warranty.annualBundle,
    twiceBundleYear1: quote.warranty.twiceBundle,
  };
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-baseline justify-between gap-4 py-3">
      <dt className="text-grey">{label}</dt>
      <dd className="text-right font-semibold text-ink">{value}</dd>
    </div>
  );
}
