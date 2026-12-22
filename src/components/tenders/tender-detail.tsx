"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { deleteTender, setTenderLibrary } from "@/features/tenders/actions";
import { dateLabel, moneyLabel } from "@/features/tenders/format";
import { groupLabel, SOURCE_LABEL } from "@/features/tenders/model";
import type { LibraryRecord, TenderRecord } from "@/features/tenders/queries";
import type { TimelineStep } from "@/features/tenders/timeline";
import { Button } from "@/components/pulse/ui";
import { PageHeader } from "@/components/pulse/page-header";
import { PersonChip, StagePill } from "@/components/tenders/stage-pill";
import { TenderForm } from "@/components/tenders/tender-form";
import { TimelineView } from "@/components/tenders/timeline-view";

export function TenderDetail({
  tender,
  timeline,
  library,
  linkedIds,
  owners,
  buyers,
  canEdit,
}: {
  tender: TenderRecord;
  timeline: TimelineStep[];
  library: LibraryRecord[];
  linkedIds: string[];
  owners: { id: string; name: string }[];
  buyers: string[];
  canEdit: boolean;
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const [busy, start] = useTransition();
  const facts = [
    ["Buyer", tender.buyer || "—"],
    ["Assigned to", tender.assigneeName || "Unassigned"],
    ["Potential value", moneyLabel(tender.potentialValue, tender.currency) || "—"],
    ["Submission deadline", dateLabel(tender.submissionDeadline) || "—"],
    ["Clarification deadline", dateLabel(tender.clarificationDeadline) || "—"],
    ["Award date", dateLabel(tender.awardDate) || "—"],
    ["Contract start", dateLabel(tender.contractStart) || "—"],
    ["Contract end", dateLabel(tender.contractEnd) || "—"],
    ["Last updated", dateLabel(tender.updatedAt) || "—"],
  ];
  return (
    <div className="space-y-6">
      <Link href="/sales/tenders" className="hover-link text-sm font-semibold underline">Tenders</Link>
      <PageHeader
        eyebrow="Pulse Sales"
        title={tender.name}
        actions={canEdit ? <Button type="button" onClick={() => setOpen(true)}>Edit</Button> : null}
      />
      <div className="flex flex-wrap items-center gap-3">
        <StagePill stage={tender.stage} />
        <PersonChip name={tender.assigneeName} />
        <span className="text-sm text-muted-foreground">{SOURCE_LABEL[tender.sourceKind]}</span>
        {tender.sourceUrl ? <a href={tender.sourceUrl} className="hover-link text-sm font-semibold underline" target="_blank" rel="noreferrer">Source</a> : null}
        {tender.radarOpportunityId ? <Link href={`/sales/radar/${tender.radarOpportunityId}`} className="hover-link text-sm font-semibold underline">Radar</Link> : null}
      </div>
      {note ? <p className="text-sm" role="status">{note}</p> : null}
      <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_20rem]">
        <section className="rounded-3xl border border-line bg-card p-5">
          <h2 className="mb-4 text-sm font-semibold">Timeline</h2>
          <TimelineView steps={timeline} />
        </section>
        <dl className="space-y-3 rounded-3xl border border-line bg-card p-5">
          {facts.map(([label, value]) => (
            <div key={label}>
              <dt className="text-xs font-semibold uppercase tracking-[0.14em] text-muted-foreground">{label}</dt>
              <dd className="mt-1 text-sm">{value}</dd>
            </div>
          ))}
          {tender.outcomeNotes ? (
            <div>
              <dt className="text-xs font-semibold uppercase tracking-[0.14em] text-muted-foreground">Outcome notes</dt>
              <dd className="mt-1 whitespace-pre-wrap text-sm">{tender.outcomeNotes}</dd>
            </div>
          ) : null}
        </dl>
      </div>
      <section className="space-y-3 rounded-3xl border border-line bg-card p-5">
        <h2 className="text-sm font-semibold">Bid library</h2>
        <form
          className="space-y-2"
          onSubmit={(event) => {
            event.preventDefault();
            const selected = [...new FormData(event.currentTarget).getAll("item")].map(String);
            start(async () => {
              const result = await setTenderLibrary(tender.id, selected);
              setNote(result?.message ?? null);
              if (result?.ok) router.refresh();
            });
          }}
        >
          <ul className="divide-y divide-line">
            {library.map((item) => (
              <li key={item.id}>
                <label className="hover-surface flex min-h-11 items-center gap-3 rounded-xl px-2 text-sm">
                  <input type="checkbox" name="item" value={item.id} defaultChecked={linkedIds.includes(item.id)} disabled={!canEdit || busy} />
                  <span className="text-muted-foreground">{groupLabel(item.group)}</span>
                  <span className="font-semibold">{item.title}</span>
                </label>
              </li>
            ))}
          </ul>
          {canEdit ? <Button type="submit" disabled={busy}>Save links</Button> : null}
        </form>
      </section>
      {canEdit ? (
        <div className="flex justify-end">
          <Button
            type="button"
            variant="danger"
            disabled={busy}
            onClick={() => start(async () => {
              const result = await deleteTender(tender.id);
              if (result?.ok) router.push("/sales/tenders");
              else setNote(result?.message ?? null);
            })}
          >
            Delete
          </Button>
        </div>
      ) : null}
      {canEdit ? <TenderForm key={tender.updatedAt} tender={tender} owners={owners} buyers={buyers} open={open} onOpenChange={setOpen} /> : null}
    </div>
  );
}
