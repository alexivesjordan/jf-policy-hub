import { Suspense } from "react";
import Link from "next/link";
import { InstallAccessPanel } from "@/components/install-access-panel";
import { InstallOpsView } from "@/components/install-ops-view";
import { SubcontractorInstallSection } from "@/components/subcontractor-install-section";
import { PageHeader } from "@/components/pulse/page-header";
import { PageSkeleton } from "@/components/pulse/states";
import { InstallVisitPhotos } from "@/components/install-visit-photos";
import { KitFollowUpPanel } from "@/components/kit-follow-up";
import { boltingWaiverUrl, installProposalUrl, listInstallChoices, listInstallWork, listVisitPhotos, readBoltingWaiver, readInstall, readKitFollowUp } from "@/features/sales/install-actions";
import { InstallWaiverPanel } from "@/components/install-waiver-panel";
import { requireOperationsUser } from "@/lib/auth";
import { moduleAllows } from "@/lib/access";

export const metadata = { title: "Install" };

export default function OperationsInstallPage({ params }: { params: Promise<{ id: string }> }) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <OpsInstall params={params} />
    </Suspense>
  );
}

async function OpsInstall({ params }: { params: Promise<{ id: string }> }) {
  const profile = await requireOperationsUser();
  const { id } = await params;
  const loaded = await readInstall(id);
  if (!loaded.ok || !loaded.install) {
    return <p>{loaded.message || "That install was not found."}</p>;
  }
  const proposalUrl = await installProposalUrl(loaded.install.proposalPath);
  const photos = await listVisitPhotos(id);
  const [tasks, choices, waiver] = await Promise.all([listInstallWork(id), listInstallChoices(), readBoltingWaiver(id)]);
  return (
    <div className="min-w-0 space-y-6">
      <Link href="/operations/installs" className="hover-link text-sm font-semibold underline decoration-primary">All installs</Link>
      <PageHeader eyebrow="Pulse Operations" title={String(loaded.install.customerName ?? "Install")} />
      <InstallOpsView
        install={loaded.install}
        proposalUrl={proposalUrl}
        canEdit={moduleAllows(profile, "operations", "edit")}
        tasks={tasks}
        installers={choices.installers}
        vansChoices={choices.vans}
      />
      <InstallWaiverPanel
        installId={id}
        waiver={waiver}
        canSend={moduleAllows(profile, "operations", "edit") && !["cancelled", "completed"].includes(String(loaded.install.status ?? ""))}
        documentUrl={await boltingWaiverUrl(waiver?.documentPath)}
      />
      <KitFollowUpPanel followUp={await readKitFollowUp(id)} />
      <InstallAccessPanel install={loaded.install} />
      <InstallVisitPhotos photos={photos} />
      <SubcontractorInstallSection profile={profile} install={loaded.install} />
    </div>
  );
}
