import { QuoteBuilder } from "@/components/fabrications/quote-builder";
import { PageHeader } from "@/components/pulse/page-header";
import { requireFabricationsUser } from "@/lib/auth";

export const metadata = { title: "New quote" };

export default async function NewFabricationQuotePage() {
  await requireFabricationsUser();
  return (
    <div className="space-y-6">
      <PageHeader eyebrow="Pulse Fabrications" title="New quote" />
      <QuoteBuilder />
    </div>
  );
}
