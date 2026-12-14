"use client";

import { useActionState, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { saveTender, type TenderActionState } from "@/features/tenders/actions";
import { SOURCE_LABEL, STAGES, type Stage } from "@/features/tenders/model";
import type { TenderRecord } from "@/features/tenders/queries";
import { Banner, Button, Field, Input, Select, TextArea } from "@/components/pulse/ui";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { StagePill } from "@/components/tenders/stage-pill";

export function TenderForm({
  tender,
  owners,
  buyers,
  open,
  onOpenChange,
}: {
  tender?: TenderRecord | null;
  owners: { id: string; name: string }[];
  buyers: string[];
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const router = useRouter();
  const [state, action, pending] = useActionState(saveTender, null as TenderActionState);
  const [stage, setStage] = useState<Stage>(tender?.stage ?? "to_qualify");
  const [source, setSource] = useState(tender?.sourceKind === "portal" ? "portal" : "manual");
  const radar = tender?.sourceKind === "radar";

  useEffect(() => {
    if (!state?.ok) return;
    onOpenChange(false);
    if (!tender && state.id) router.push(`/sales/tenders/${state.id}`);
    else router.refresh();
  }, [state, onOpenChange, router, tender]);

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent side="right" className="w-[min(100%,36rem)] overflow-y-auto bg-card">
        <SheetHeader>
          <SheetTitle className="font-display text-2xl">{tender ? "Edit tender" : "Create tender"}</SheetTitle>
          <SheetDescription className="sr-only">{tender ? "Edit tender" : "Create tender"}</SheetDescription>
        </SheetHeader>
        <form action={action} className="flex flex-1 flex-col gap-4 px-4 pb-6">
          {tender ? <input type="hidden" name="id" value={tender.id} /> : null}
          {state && !state.ok ? <Banner tone="error">{state.message}</Banner> : null}
          <label className="block space-y-1.5">
            <span className="text-sm font-semibold">Name <span className="text-primary">*</span></span>
            <Input name="name" required maxLength={300} defaultValue={tender?.name ?? ""} placeholder="Name this tender" autoComplete="off" />
          </label>
          <Field label="Buyer">
            <Input name="buyer" list="tender-buyers" maxLength={250} defaultValue={tender?.buyer ?? ""} autoComplete="off" />
            <datalist id="tender-buyers">
              {buyers.map((buyer) => <option key={buyer} value={buyer} />)}
            </datalist>
          </Field>
          <fieldset className="space-y-2">
            <legend className="text-sm font-semibold">Stage</legend>
            <input type="hidden" name="stage" value={stage} />
            <div className="flex flex-col gap-1 rounded-2xl border border-line p-1">
              {STAGES.map((option) => (
                <button
                  key={option}
                  type="button"
                  className="hover-surface flex min-h-11 items-center justify-between rounded-xl px-2 text-left"
                  aria-pressed={stage === option}
                  onClick={() => setStage(option)}
                >
                  <StagePill stage={option} />
                  {stage === option ? <span className="text-sm text-primary" aria-hidden="true">✓</span> : null}
                </button>
              ))}
            </div>
          </fieldset>
          <Field label="Assigned to">
            <Select name="assignee_id" defaultValue={tender?.assigneeId ?? ""}>
              <option value="">Unassigned</option>
              {owners.map((owner) => <option key={owner.id} value={owner.id}>{owner.name}</option>)}
            </Select>
          </Field>
          <Field label="Potential value">
            <Input name="potential_value" inputMode="decimal" defaultValue={tender?.potentialValue ?? ""} placeholder="£" />
          </Field>
          <Field label="Submission deadline">
            <Input name="submission_deadline" type="date" defaultValue={tender?.submissionDeadline ?? ""} />
          </Field>
          <Field label="Clarification deadline">
            <Input name="clarification_deadline" type="date" defaultValue={tender?.clarificationDeadline ?? ""} />
          </Field>
          <Field label="Award date">
            <Input name="award_date" type="date" defaultValue={tender?.awardDate ?? ""} />
          </Field>
          <Field label="Contract start">
            <Input name="contract_start" type="date" defaultValue={tender?.contractStart ?? ""} />
          </Field>
          <Field label="Contract end">
            <Input name="contract_end" type="date" defaultValue={tender?.contractEnd ?? ""} />
          </Field>
          {radar ? (
            <p className="text-sm">
              <span className="font-semibold">Source </span>
              {SOURCE_LABEL.radar}
              {tender?.sourceUrl ? <a className="hover-link ml-2 font-semibold underline" href={tender.sourceUrl} target="_blank" rel="noreferrer">Notice</a> : null}
            </p>
          ) : (
            <>
              <Field label="Source">
                <Select name="source_kind" value={source} onChange={(event) => setSource(event.target.value)}>
                  <option value="manual">Manual</option>
                  <option value="portal">Portal</option>
                </Select>
              </Field>
              {source === "portal" ? (
                <Field label="Portal URL">
                  <Input name="source_url" type="url" required defaultValue={tender?.sourceUrl ?? ""} placeholder="https://" />
                </Field>
              ) : <input type="hidden" name="source_url" value={tender?.sourceUrl ?? ""} />}
            </>
          )}
          <Field label="Outcome notes">
            <TextArea name="outcome_notes" maxLength={4000} defaultValue={tender?.outcomeNotes ?? ""} className="min-h-24" />
          </Field>
          <Button type="submit" disabled={pending}>{pending ? "Saving" : tender ? "Save" : "Create tender"}</Button>
        </form>
      </SheetContent>
    </Sheet>
  );
}
