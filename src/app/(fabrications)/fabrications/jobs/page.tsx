import Link from "next/link";
import { PageHeader } from "@/components/pulse/page-header";
import { loadFabBoard } from "@/features/fabrications/queries";
import { requireFabricationsUser } from "@/lib/auth";
import { stageLabel } from "@/lib/fabrications/types";

export const metadata = { title: "Jobs" };

export default async function FabricationJobsPage() {
  await requireFabricationsUser();
  const board = await loadFabBoard();
  return (
    <div className="space-y-6">
      <PageHeader eyebrow="Pulse Fabrications" title="Jobs" />
      <div className="overflow-x-auto rounded-3xl border border-line bg-card">
        <table className="w-full text-left text-sm">
          <thead>
            <tr className="border-b border-line text-xs text-grey">
              <th className="px-5 py-3 font-medium">Job</th>
              <th className="px-5 py-3 font-medium">Customer</th>
              <th className="px-5 py-3 font-medium">Stage</th>
              <th className="px-5 py-3 font-medium">Promised</th>
            </tr>
          </thead>
          <tbody>
            {board.jobs.map((job) => (
              <tr key={job.id} className="hover-row border-b border-line">
                <td className="px-5 py-4"><Link href={`/fabrications/jobs/${job.id}`} className="font-semibold">{job.quote_number}</Link></td>
                <td className="px-5 py-4">{job.customer_name}</td>
                <td className="px-5 py-4">{stageLabel(job.stage)}</td>
                <td className="px-5 py-4">{job.promised_on ?? "—"}</td>
              </tr>
            ))}
          </tbody>
        </table>
        {board.jobs.length === 0 ? <p className="px-5 py-8 text-sm text-grey">No jobs</p> : null}
      </div>
    </div>
  );
}
