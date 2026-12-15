import { Suspense } from "react";
import Link from "next/link";
import { redirect } from "next/navigation";
import { QuoteDetailView } from "@/components/sales/quote-detail";
import { PageSkeleton } from "@/components/pulse/states";
import { readLongCarryThresholdM } from "@/features/sales/quote-access";
import { quoteListHref } from "@/features/sales/quote-list";
import { loadQuoteDetail } from "@/features/sales/quote-queries";
import { requireSalesUser } from "@/lib/auth";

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
  await requireSalesUser();
  const { id } = await params;
  if (!ID.test(id)) return <p>That quote was not found.</p>;
  const quote = await loadQuoteDetail(id);
  if (!quote) return <p>That quote was not found.</p>;
  const href = quoteListHref(quote);
  if (href.startsWith("/sales/installs/")) redirect(href);
  return (
    <div className="space-y-4">
      <Link href="/sales/quotes" className="hover-link text-sm font-semibold underline decoration-primary">All quotes</Link>
      <QuoteDetailView quote={quote} longCarryThresholdM={await readLongCarryThresholdM()} />
    </div>
  );
}
