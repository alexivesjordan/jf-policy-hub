import { Suspense } from "react";
import Link from "next/link";
import { InstallAccessPanel } from "@/components/install-access-panel";
import { InstallOpsView } from "@/components/install-ops-view";
import { SubcontractorInstallSection } from "@/components/subcontractor-install-section";
import { PageSkeleton } from "@/components/pulse/states";
import { InstallVisitPhotos } from "@/components/install-visit-photos";
import { KitFollowUpPanel } from "@/components/kit-follow-up";
import { installProposalUrl, listInstallChoices, listInstallWork, listVisitPhotos, readInstall, readKitFollowUp } from "@/features/sales/install-actions";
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
  const [tasks, choices] = await Promise.all([listInstallWork(id), listInstallChoices()]);
  return (
    <div className="space-y-4">
      <Link href="/operations/installs" className="hover-link text-sm font-semibold underline decoration-primary">All installs</Link>
      <InstallOpsView
        install={loaded.install}
        proposalUrl={proposalUrl}
        canEdit={moduleAllows(profile, "operations", "edit")}
        tasks={tasks}
        installers={choices.installers}
        vansChoices={choices.vans}
      />
      <KitFollowUpPanel followUp={await readKitFollowUp(id)} />
      <InstallAccessPanel install={loaded.install} />
      <InstallVisitPhotos photos={photos} />
      <SubcontractorInstallSection profile={profile} install={loaded.install} />
    </div>
  );
}
