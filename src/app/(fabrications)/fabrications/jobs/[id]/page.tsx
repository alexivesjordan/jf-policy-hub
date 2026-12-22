import { Suspense } from "react";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { PageSkeleton } from "@/components/pulse/states";
import { PageHeader } from "@/components/pulse/page-header";
import { addFabNote, assignFabJob, moveFabJob, sendReadyEmail } from "@/features/fabrications/actions";
import { loadFabBoard, loadFabConflicts, loadFabJob } from "@/features/fabrications/queries";
import type { FabEvent, FabJob, FabNote } from "@/features/fabrications/model";
import { requireFabricationsUser } from "@/lib/auth";
import { clashWarnings } from "@/lib/fabrications/availability";
import { nextStage } from "@/lib/fabrications/routing";
import { isValidCustomerEmail } from "@/lib/fabrications/email";
import { stageLabel } from "@/lib/fabrications/types";

export const metadata = { title: "Job" };

export default function FabricationJobPage({ params }: { params: Promise<{ id: string }> }) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <JobDetail params={params} />
    </Suspense>
  );
}

async function JobDetail({ params }: { params: Promise<{ id: string }> }) {
  await connection();
  await requireFabricationsUser();
  const { id } = await params;
  const detail = await loadFabJob(id);
  const job = detail?.job as FabJob | null;
  if (!job) notFound();
  const board = await loadFabBoard();
  const next = nextStage(job.category, job.stage);
  const day = job.promised_on || new Date().toISOString().slice(0, 10);
  const candidates = board.resources.filter((resource) => job.stage === "coating" ? resource.resourceType === "installer" : resource.resourceType === "fabricator");
  const warnings = [];
  for (const resource of candidates) {
    const conflicts = await loadFabConflicts(resource.id, day);
    if (conflicts.length) warnings.push({ name: resource.name, lines: clashWarnings(conflicts.map((row) => ({ kind: row.kind as "leave" | "powder_coating" | "service" | "install" | "fabrication", label: row.label }))) });
  }
  const events = (detail?.events ?? []) as FabEvent[];
  const notes = (detail?.notes ?? []) as FabNote[];
  return (
    <div className="space-y-6">
      <PageHeader eyebrow="Pulse Fabrications" title={job.quote_number} />
      <div className="rounded-3xl border border-line bg-card p-5">
        <p className="font-semibold">{job.customer_name}</p>
        <p className="mt-1 text-sm text-grey">{job.description}</p>
        <p className="mt-3 text-sm">{stageLabel(job.stage)}</p>
        {job.handover_confirmed_at ? <p className="mt-2 text-sm">Handover confirmed {job.handover_confirmed_at}</p> : null}
      </div>
      {warnings.length ? (
        <div role="status" className="rounded-3xl border border-red/30 bg-card p-5 text-sm">
          {warnings.map((warning) => (
            <p key={warning.name}><span className="font-semibold">{warning.name}</span> · {warning.lines.join(" · ")}</p>
          ))}
        </div>
      ) : null}
      <form action={assignFabJob} className="flex flex-wrap gap-2">
        <input type="hidden" name="jobId" value={job.id} />
        <select name="resourceId" className="h-11 rounded-full border border-line px-3 text-sm" defaultValue={job.assignee_resource_id ?? ""}>
          <option value="">Assign</option>
          {candidates.map((resource) => <option key={resource.id} value={resource.id}>{resource.name}</option>)}
        </select>
        <button className="h-11 rounded-full border border-line px-4 text-sm font-semibold">Save assignment</button>
      </form>
      {next ? (
        <form action={moveFabJob} className="space-y-3 rounded-3xl border border-line bg-card p-5">
          <input type="hidden" name="jobId" value={job.id} />
          <input type="hidden" name="stage" value={next} />
          {next === "handover_area" ? (
            <label className="flex items-start gap-2 text-sm">
              <input type="checkbox" name="handover" value="yes" required className="mt-1" />
              Item is in the handover area in the powder coating room
            </label>
          ) : null}
          <input name="note" placeholder="Note" className="h-11 w-full rounded-full border border-line px-3 text-sm" />
          <button className="h-11 rounded-full bg-red px-4 text-sm font-semibold text-white">Move to {stageLabel(next)}</button>
        </form>
      ) : null}
      {job.stage === "handover_area" && job.job_kind === "external" ? (
        <form action={sendReadyEmail}>
          <input type="hidden" name="jobId" value={job.id} />
          <button disabled={!isValidCustomerEmail(job.customer_email) || Boolean(job.ready_email_sent_at)} className="h-11 rounded-full bg-red px-4 text-sm font-semibold text-white disabled:opacity-50">
            {job.ready_email_sent_at ? "Ready email sent" : "Send ready to collect"}
          </button>
        </form>
      ) : null}
      <form action={addFabNote} className="flex gap-2">
        <input type="hidden" name="jobId" value={job.id} />
        <input name="body" placeholder="Note" className="h-11 flex-1 rounded-full border border-line px-3 text-sm" />
        <button className="h-11 rounded-full border border-line px-4 text-sm font-semibold">Add note</button>
      </form>
      <ul className="space-y-2 text-sm">
        {notes.map((note) => <li key={note.id} className="rounded-2xl border border-line px-4 py-3">{note.body}</li>)}
      </ul>
      <ol className="space-y-2 text-sm text-grey">
        {events.map((event) => <li key={event.id}>{event.from_stage ?? "—"} → {event.to_stage}{event.note ? ` · ${event.note}` : ""}</li>)}
      </ol>
    </div>
  );
}
