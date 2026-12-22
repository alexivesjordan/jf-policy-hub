import Link from "next/link";
import { QuoteList } from "@/components/fabrications/quote-list";
import { PageHeader } from "@/components/pulse/page-header";
import { loadFabBoard } from "@/features/fabrications/queries";
import { requireFabricationsUser } from "@/lib/auth";

export const metadata = { title: "Quotes" };

export default async function FabricationQuotesPage() {
  await requireFabricationsUser();
  const board = await loadFabBoard();
  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Pulse Fabrications"
        title="Quotes"
        actions={<Link href="/fabrications/quotes/new" className="inline-flex h-11 items-center rounded-full border border-line px-4 text-sm font-semibold">New quote</Link>}
      />
      <QuoteList quotes={board.quotes} />
    </div>
  );
}
