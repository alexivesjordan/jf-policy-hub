"use client";

import { useActionState, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { reviewOpportunity, type RadarActionState } from "@/features/radar/actions";
import { trackInTenders } from "@/features/tenders/actions";
import { archiveOpportunity, rejectOpportunity, saveOpportunitySales } from "@/features/radar/detail-actions";
import { OUTREACH_OPTIONS, PIPELINE_OPTIONS, optionLabel } from "@/features/radar/labels";
import type { OpportunityDetail } from "@/features/radar/detail";
import { Banner, Button, Field, Input, Select, TextArea } from "@/components/pulse/ui";

export function SalesCard({
  item,
  canEdit,
  owners,
  hubspotConnected,
  trackedId = null,
}: {
  item: OpportunityDetail;
  canEdit: boolean;
  owners: { id: string; name: string }[];
  hubspotConnected: boolean;
  trackedId?: string | null;
}) {
  const router = useRouter();
  const [tracked, setTracked] = useState(trackedId);
  const [state, save, pending] = useActionState(saveOpportunitySales, null as RadarActionState);
  const [pushState, push, pushPending] = useActionState(reviewOpportunity, null as RadarActionState);
  const [note, setNote] = useState<string | null>(null);
  const [busy, start] = useTransition();
  const pushed = item.status === "pushed_to_hubspot";
  const locked = !canEdit || pending || busy || pushPending;

  function run(action: () => Promise<RadarActionState>) {
    start(async () => {
      const result = await action();
      setNote(result?.message ?? null);
    });
  }

  return (
    <section className="space-y-4 rounded-3xl border border-line bg-card p-5">
      <div className="flex items-center justify-between gap-3">
        <h2 className="text-sm font-semibold">Sales</h2>
        <p className="text-xs font-semibold uppercase tracking-[0.14em] text-muted-foreground">{optionLabel(PIPELINE_OPTIONS, item.status)}</p>
      </div>
      {item.kind === "tender" ? (
        tracked ? (
          <Link href={`/sales/tenders/${tracked}`} className="hover-link inline-flex min-h-11 items-center text-sm font-semibold underline">Tracked</Link>
        ) : canEdit ? (
          <Button
            type="button"
            variant="secondary"
            disabled={locked}
            onClick={() => run(async () => {
              const result = await trackInTenders(item.id);
              if (result?.ok && result.id) {
                setTracked(result.id);
                router.refresh();
              }
              return result;
            })}
          >
            Track in Tenders
          </Button>
        ) : null
      ) : null}
      {item.dismissReason ? <p className="text-sm text-muted-foreground">{item.dismissReason}</p> : null}
      {state?.message ? <Banner tone={state.ok ? "success" : "error"}>{state.message}</Banner> : null}
      {pushState?.message ? <Banner tone={pushState.ok ? "success" : "error"}>{pushState.message}</Banner> : null}
      {note ? <p className="text-sm" role="status">{note}</p> : null}
      <form action={save} className="space-y-3">
        <input type="hidden" name="id" value={item.id} />
        <Field label="Outreach">
          <Select name="outreach_status" defaultValue={item.outreachStatus} disabled={locked}>
            {OUTREACH_OPTIONS.map(([value, label]) => (
              <option key={value} value={value}>{label}</option>
            ))}
          </Select>
        </Field>
        <Field label="Follow-up">
          <Input name="next_follow_up" type="date" defaultValue={item.nextFollowUp?.slice(0, 10) ?? ""} disabled={locked} />
        </Field>
        <Field label="Owner">
          <Select name="owner_id" defaultValue={item.ownerId ?? ""} disabled={locked}>
            <option value="">Unassigned</option>
            {owners.map((owner) => (
              <option key={owner.id} value={owner.id}>{owner.name}</option>
            ))}
          </Select>
        </Field>
        <Field label="Notes">
          <TextArea name="sales_notes" defaultValue={item.salesNotes} maxLength={5000} disabled={locked} className="min-h-24" />
        </Field>
        {canEdit ? <Button type="submit" disabled={locked}>Save</Button> : null}
      </form>
      {canEdit ? (
        <div className="space-y-3 border-t border-line pt-4">
          {pushed ? null : (
            <div className="flex flex-wrap gap-2">
              <Button type="button" variant="secondary" disabled={locked} onClick={() => run(() => archiveOpportunity(item.id, Boolean(item.archivedAt)))}>
                {item.archivedAt ? "Restore" : "Archive"}
              </Button>
              {hubspotConnected ? (
                <form action={push}>
                  <input type="hidden" name="id" value={item.id} />
                  <Button type="submit" name="intent" value="push" disabled={locked}>Push to HubSpot</Button>
                </form>
              ) : (
                <Button type="button" variant="secondary" disabled>HubSpot isn&apos;t connected</Button>
              )}
            </div>
          )}
          {pushed ? null : (
            <form
              className="flex flex-col gap-2 sm:flex-row sm:items-end"
              onSubmit={(event) => {
                event.preventDefault();
                const reason = String(new FormData(event.currentTarget).get("reason") ?? "");
                run(() => rejectOpportunity(item.id, reason));
              }}
            >
              <Field label="Reason">
                <Input name="reason" maxLength={500} disabled={locked} />
              </Field>
              <Button type="submit" variant="danger" disabled={locked}>Reject</Button>
            </form>
          )}
          {item.hubspotDealUrl ? (
            <a href={item.hubspotDealUrl} className="hover-link text-sm font-semibold underline" target="_blank" rel="noreferrer">HubSpot deal</a>
          ) : null}
        </div>
      ) : null}
    </section>
  );
}
