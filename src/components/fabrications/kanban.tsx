import Link from "next/link";
import type { FabJob } from "@/features/fabrications/model";
import { priorityLabel, stageLabel, type JobStage } from "@/lib/fabrications/types";

export function Kanban({ jobs, stages }: { jobs: FabJob[]; stages: JobStage[] }) {
  return (
    <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
      {stages.map((stage) => {
        const rows = jobs.filter((job) => job.stage === stage);
        return (
          <section key={stage} className="rounded-3xl border border-line bg-card p-4">
            <div className="mb-3 flex items-center justify-between">
              <h2 className="text-sm font-semibold">{stageLabel(stage)}</h2>
              <span className="text-xs text-grey">{rows.length}</span>
            </div>
            <ul className="space-y-3">
              {rows.map((job) => (
                <li key={job.id}>
                  <Link href={`/fabrications/jobs/${job.id}`} className="hover-row block rounded-2xl border border-line px-4 py-4">
                    <p className="font-semibold">{job.quote_number}</p>
                    <p className="mt-1 text-sm">{job.customer_name}</p>
                    <p className="mt-2 text-xs text-grey">{priorityLabel(job.priority)}{job.promised_on ? ` · ${job.promised_on}` : ""}</p>
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        );
      })}
    </div>
  );
}
