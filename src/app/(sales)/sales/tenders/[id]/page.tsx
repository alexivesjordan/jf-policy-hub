import { notFound } from "next/navigation";
import { Suspense } from "react";
import { connection } from "next/server";
import { TenderDetail } from "@/components/tenders/tender-detail";
import { PageSkeleton } from "@/components/pulse/states";
import { canEditRadar, requireRadarUser } from "@/features/radar/access";
import { buyerSuggestions, loadLibrary, loadLinkedLibraryIds, loadTender, loadTimeline, salesOwners } from "@/features/tenders/queries";

export const metadata = { title: "Tender" };

const UUID = /^[0-9a-f-]{36}$/i;

export default function TenderPage({ params }: { params: Promise<{ id: string }> }) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <TenderScreen params={params} />
    </Suspense>
  );
}

async function TenderScreen({ params }: { params: Promise<{ id: string }> }) {
  await connection();
  const profile = await requireRadarUser();
  const { id } = await params;
  if (!UUID.test(id)) notFound();
  const tender = await loadTender(id);
  if (!tender) notFound();
  const [timeline, library, linkedIds, owners, buyers] = await Promise.all([
    loadTimeline(tender),
    loadLibrary(),
    loadLinkedLibraryIds(id),
    salesOwners(),
    buyerSuggestions(),
  ]);
  return (
    <TenderDetail
      tender={tender}
      timeline={timeline}
      library={library}
      linkedIds={linkedIds}
      owners={owners}
      buyers={buyers}
      canEdit={canEditRadar(profile)}
    />
  );
}
