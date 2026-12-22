import { Suspense } from "react";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { PageSkeleton } from "@/components/pulse/states";
import { QuoteBuilder } from "@/components/fabrications/quote-builder";
import { PageHeader } from "@/components/pulse/page-header";
import { approveFabQuote, convertFabQuote, sendFabQuote } from "@/features/fabrications/actions";
import { loadFabQuote } from "@/features/fabrications/queries";
import { requireFabricationsUser } from "@/lib/auth";
import { customerQuoteView, isValidCustomerEmail } from "@/lib/fabrications/email";
import { priceQuote } from "@/lib/fabrications/pricing";

export const metadata = { title: "Quote" };

export default function FabricationQuoteDetailPage({ params }: { params: Promise<{ id: string }> }) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <QuoteDetail params={params} />
    </Suspense>
  );
}

async function QuoteDetail({ params }: { params: Promise<{ id: string }> }) {
  await connection();
  await requireFabricationsUser();
  const { id } = await params;
  const quote = await loadFabQuote(id);
  if (!quote) notFound();
  const totals = priceQuote({
    category: quote.category,
    labour: quote.labour,
    materials: quote.materials,
    extrasNotAllowedFor: quote.extras_not_allowed_for,
  });
  const preview = customerQuoteView({
    quoteNumber: quote.quote_number,
    customerName: quote.customer_name,
    description: quote.description,
    category: quote.category,
    labour: quote.labour,
    materials: quote.materials,
  });
  const canSend = isValidCustomerEmail(quote.customer_email);
  return (
    <div className="space-y-6">
      <PageHeader eyebrow="Pulse Fabrications" title={quote.quote_number} />
      {quote.status === "draft" || quote.status === "sent" ? (
        <QuoteBuilder
          quoteId={quote.id}
          initial={{
            customerName: quote.customer_name,
            customerEmail: quote.customer_email ?? "",
            poNumber: quote.po_number ?? "",
            jordanRef: quote.jordan_ref ?? "",
            description: quote.description,
            promisedOn: quote.promised_on ?? "",
            priority: quote.priority,
            notes: quote.notes ?? "",
            category: quote.category,
            jobKind: quote.job_kind,
            quotedOn: quote.quoted_on,
            labour: quote.labour,
            materials: quote.materials,
            extras: quote.extras_not_allowed_for,
          }}
        />
      ) : null}
      <section className="rounded-3xl border border-line bg-card p-5">
        <p className="text-xs font-semibold uppercase tracking-[0.18em] text-grey">Jordan Metalwork</p>
        <h2 className="mt-2 font-display text-2xl">{preview.quoteNumber}</h2>
        <p className="mt-2">{preview.customerName}</p>
        <p className="text-sm text-grey">{preview.description}</p>
        <ul className="mt-4 space-y-1 text-sm">
          {preview.materials.map((line) => <li key={line.description}>{line.description} × {line.qty} · £{line.lineTotal.toFixed(2)}</li>)}
        </ul>
        <dl className="mt-4 space-y-1 text-sm">
          <div className="flex justify-between"><dt>Total ex VAT</dt><dd>£{preview.totalExVat.toFixed(2)}</dd></div>
          <div className="flex justify-between"><dt>VAT</dt><dd>£{preview.vat.toFixed(2)}</dd></div>
          <div className="flex justify-between font-semibold"><dt>Total inc VAT</dt><dd>£{preview.totalIncVat.toFixed(2)}</dd></div>
        </dl>
        <p className="sr-only">{totals.profit}</p>
      </section>
      <div className="flex flex-wrap gap-2">
        <form action={sendFabQuote}>
          <input type="hidden" name="id" value={quote.id} />
          <button disabled={!canSend} className="h-11 rounded-full bg-red px-4 text-sm font-semibold text-white disabled:opacity-50">Send quote</button>
        </form>
        {!canSend ? <p className="self-center text-sm text-grey">Customer email required</p> : null}
        <form action={approveFabQuote} className="flex flex-wrap gap-2">
          <input type="hidden" name="id" value={quote.id} />
          <input name="po" placeholder="PO" className="h-11 rounded-full border border-line px-3 text-sm" />
          <input name="note" placeholder="Approval note" className="h-11 rounded-full border border-line px-3 text-sm" />
          <input name="promised" type="date" className="h-11 rounded-full border border-line px-3 text-sm" />
          <button className="h-11 rounded-full border border-line px-4 text-sm font-semibold">Go-ahead</button>
        </form>
        {quote.status === "approved" ? (
          <form action={convertFabQuote}>
            <input type="hidden" name="id" value={quote.id} />
            <button className="h-11 rounded-full border border-line px-4 text-sm font-semibold">Convert to job</button>
          </form>
        ) : null}
      </div>
    </div>
  );
}
