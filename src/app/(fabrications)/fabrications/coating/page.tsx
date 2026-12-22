import { Kanban } from "@/components/fabrications/kanban";
import { PageHeader } from "@/components/pulse/page-header";
import { loadFabBoard } from "@/features/fabrications/queries";
import { requireFabricationsUser } from "@/lib/auth";

export const metadata = { title: "Powder coating" };

export default async function CoatingKanbanPage() {
  await requireFabricationsUser();
  const board = await loadFabBoard();
  const jobs = board.jobs.filter((job) => job.category !== "fabrication");
  return (
    <div className="space-y-6">
      <PageHeader eyebrow="Pulse Fabrications" title="Powder coating" />
      <Kanban jobs={jobs} stages={["coating", "handover_area", "booked_in_or_collected"]} />
    </div>
  );
}
