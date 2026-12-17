import { Suspense } from "react";
import Link from "next/link";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { QuoteDetailView } from "@/components/sales/quote-detail";
import { PageSkeleton } from "@/components/pulse/states";
import { readLongCarryThresholdM } from "@/features/sales/quote-access";
import { quoteListHref } from "@/features/sales/quote-list";
import { loadQuoteDetail } from "@/features/sales/quote-queries";
import { offerForQuote } from "@/features/subcontractors/quote-actions";
import { requireSalesUser } from "@/lib/auth";
import { completeAccessAnswers } from "@/lib/installs/access-answers";
import { estimateMilesFromKingsLynn } from "@/lib/pricer/postcode";
import { floorTier, priceFitKit } from "@/lib/pricer/rate-card";

export const metadata = { title: "Quote" };

const ID = /^[0-9a-f-]{36}$/i;

export default function QuoteDetailPage({ params }: { params: Promise<{ id: string }> }) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <QuoteDetail params={params} />
    </Suspense>
  );
}

async function QuoteDetail({ params }: { params: Promise<{ id: string }> }) {
  await connection();
  await requireSalesUser();
  const { id } = await params;
  if (!ID.test(id)) return <p>That quote was not found.</p>;
  const quote = await loadQuoteDetail(id);
  if (!quote) return <p>That quote was not found.</p>;
  const href = quoteListHref(quote);
  if (href.startsWith("/sales/installs/")) redirect(href);
  const access = completeAccessAnswers(quote.access);
  const longCarryThresholdM = await readLongCarryThresholdM();
  const rateCard = quote.quoteMode === "subcontractor"
    ? null
    : quote.rateCard ?? (quote.lines.length
      ? priceFitKit({
          lines: quote.lines.map((line) => ({
            sku: line.sku,
            productName: line.description,
            category: line.category,
            qty: line.qty,
          })),
          tier: floorTier(access),
          distance: estimateMilesFromKingsLynn(quote.postcode),
          installDays: quote.installDays,
          crew: 2,
          kitBolted: access?.kitBolted === "yes",
        })
      : null);
  const offer = quote.kind === "ppm" ? null : await offerForQuote({
    id: quote.id,
    orderNumber: quote.orderNumber,
    customerName: quote.customerName,
    postcode: quote.postcode,
    lines: quote.lines,
    access,
  }).catch(() => null);
  return (
    <div className="space-y-4">
      <Link href="/sales/quotes" className="hover-link text-sm font-semibold underline decoration-primary">All quotes</Link>
      <QuoteDetailView quote={quote} longCarryThresholdM={longCarryThresholdM} rateCard={rateCard} offer={offer} />
    </div>
  );
}
