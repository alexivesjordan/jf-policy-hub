import { Kanban } from "@/components/fabrications/kanban";
import { PageHeader } from "@/components/pulse/page-header";
import { loadFabBoard } from "@/features/fabrications/queries";
import { requireFabricationsUser } from "@/lib/auth";

export const metadata = { title: "Fabrication" };

export default async function FabricationKanbanPage() {
  await requireFabricationsUser();
  const board = await loadFabBoard();
  const jobs = board.jobs.filter((job) => job.category !== "coating");
  return (
    <div className="space-y-6">
      <PageHeader eyebrow="Pulse Fabrications" title="Fabrication" />
      <Kanban jobs={jobs} stages={["fabrication", "coating", "handover_area", "booked_in_or_collected"]} />
    </div>
  );
}
