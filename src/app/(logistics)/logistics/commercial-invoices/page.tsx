import { CommercialInvoiceWorkspace } from "@/components/logistics/commercial-invoice-workspace";
import { PageHeader } from "@/components/pulse/page-header";
import { TextLink } from "@/components/pulse/ui";
import { loadInvoicePrefill } from "@/features/logistics/commercial-invoice/prefill";
import { loadPackPrefill } from "@/features/logistics/packing/queries";

export const metadata = { title: "Commercial invoices" };

export default async function CommercialInvoicesPage({ searchParams }: { searchParams: Promise<{ from?: string; pack?: string }> }) {
  const params = await searchParams;
  const prefill = await loadInvoicePrefill(params.from);
  const pack = prefill ? null : await loadPackPrefill(params.pack);
  return (
    <div className="min-w-0 space-y-6">
      <PageHeader
        eyebrow="Pulse Logistics"
        title="Commercial invoices"
        actions={<TextLink href="/logistics/commercial-invoices/search" variant="secondary">Search</TextLink>}
      />
      <CommercialInvoiceWorkspace key={params.from ?? params.pack ?? "new"} prefill={prefill} pack={pack} />
    </div>
  );
}
