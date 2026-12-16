"use client";

import { useActionState, useState, useTransition } from "react";
import { logOutreachAsSent, saveOutreachDraft, saveRadarResearch, verifyOpportunity } from "@/features/radar/tab-actions";
import type { RadarActionState } from "@/features/radar/actions";
import { moneyRange, optionLabel, shortDate } from "@/features/radar/labels";
import { OUTREACH_CHANNELS, OUTREACH_TEMPLATES, fillTemplate } from "@/features/radar/outreach";
import type { OpportunityDetail } from "@/features/radar/detail";
import { Banner, Button, Field, Input, Select, TextArea } from "@/components/pulse/ui";

export function EquipmentTab({ item, canEdit }: { item: OpportunityDetail; canEdit: boolean }) {
  return (
    <div className="space-y-4">
      <section className="grid gap-3 rounded-3xl border border-line bg-card p-5 sm:grid-cols-2">
        <Fact label="Value" value={moneyRange(item.estValueLow, item.estValueHigh) || "Unknown"} />
        <Fact label="Basis" value={item.valueBasis || "Unknown"} />
        <Fact label="Facilities" value={item.facilities.join(", ") || "None listed"} />
      </section>
      <ResearchForm item={item} canEdit={canEdit} equipment />
    </div>
  );
}

export function ResearchTab({ item, canEdit }: { item: OpportunityDetail; canEdit: boolean }) {
  const [note, setNote] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const [checkedAt] = useState(() => Date.now());
  const stale = !item.lastVerifiedAt || checkedAt - Date.parse(item.lastVerifiedAt) > 30 * 86_400_000;
  return (
    <div className="space-y-4">
      <section className="flex flex-wrap items-center justify-between gap-3 rounded-3xl border border-line bg-card p-5">
        <div>
          <h2 className="text-sm font-semibold">Evidence</h2>
          <p className="text-sm text-muted-foreground">
            {item.lastVerifiedAt ? `Verified ${shortDate(item.lastVerifiedAt)}` : "Not verified"}
            {stale ? " · Due" : ""}
          </p>
        </div>
        {canEdit ? (
          <Button type="button" variant="secondary" disabled={pending} onClick={() => start(async () => {
            const result = await verifyOpportunity(item.id);
            setNote(result?.message ?? null);
          })}>Verify</Button>
        ) : null}
      </section>
      {note ? <p className="text-sm" role="status">{note}</p> : null}
      <ResearchForm item={item} canEdit={canEdit} />
      <section className="space-y-2 rounded-3xl border border-line bg-card p-5">
        <h2 className="text-sm font-semibold">Sources</h2>
        {item.sources.length ? item.sources.map((source) => (
          <a key={source.id} href={source.url} target="_blank" rel="noreferrer" className="hover-link block text-sm font-semibold underline">{source.title}</a>
        )) : <p className="text-sm text-muted-foreground">No sources.</p>}
      </section>
    </div>
  );
}

export function OutreachTab({ item, canEdit }: { item: OpportunityDetail; canEdit: boolean }) {
  const [draftState, saveDraft, draftPending] = useActionState(saveOutreachDraft, null as RadarActionState);
  const [logState, logSent, logPending] = useActionState(logOutreachAsSent, null as RadarActionState);
  const [subject, setSubject] = useState(item.draft?.subject ?? "");
  const [body, setBody] = useState(item.draft?.body ?? "");
  const locked = !canEdit || draftPending || logPending;

  function applyTemplate(id: string) {
    const filled = fillTemplate(id, { company: item.companyName || item.buyer, headline: item.headline });
    if (!filled) return;
    setSubject(filled.subject);
    setBody(filled.body);
  }

  return (
    <div className="space-y-4">
      <section className="space-y-3 rounded-3xl border border-line bg-card p-5">
        <h2 className="text-sm font-semibold">Draft</h2>
        {draftState?.message ? <Banner tone={draftState.ok ? "success" : "error"}>{draftState.message}</Banner> : null}
        {canEdit ? (
          <Field label="Template">
            <Select value="" onChange={(event) => applyTemplate(event.target.value)} disabled={locked}>
              <option value="">Choose</option>
              {OUTREACH_TEMPLATES.map((template) => <option key={template.id} value={template.id}>{template.label}</option>)}
            </Select>
          </Field>
        ) : null}
        <form action={saveDraft} className="space-y-3">
          <input type="hidden" name="opportunity_id" value={item.id} />
          <Field label="Subject"><Input name="subject" value={subject} onChange={(event) => setSubject(event.target.value)} disabled={locked} /></Field>
          <Field label="Message"><TextArea name="body" value={body} onChange={(event) => setBody(event.target.value)} disabled={locked} /></Field>
          {canEdit ? <Button type="submit" variant="secondary" disabled={locked}>Save draft</Button> : null}
        </form>
      </section>
      <section className="space-y-3 rounded-3xl border border-line bg-card p-5">
        <h2 className="text-sm font-semibold">Log as sent</h2>
        {logState?.message ? <Banner tone={logState.ok ? "success" : "error"}>{logState.message}</Banner> : null}
        {canEdit ? (
          <form action={logSent} className="space-y-3">
            <input type="hidden" name="opportunity_id" value={item.id} />
            <Field label="Channel">
              <Select name="channel" defaultValue="email" disabled={locked}>
                {OUTREACH_CHANNELS.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
              </Select>
            </Field>
            <Field label="Subject"><Input name="subject" value={subject} onChange={(event) => setSubject(event.target.value)} disabled={locked} /></Field>
            <Field label="Message"><TextArea name="body" value={body} onChange={(event) => setBody(event.target.value)} disabled={locked} /></Field>
            <Button type="submit" disabled={locked}>Log as sent</Button>
          </form>
        ) : null}
        {item.outreachLog.length ? (
          <ul className="space-y-3 border-t border-line pt-3">
            {item.outreachLog.map((entry) => (
              <li key={entry.id} className="text-sm">
                <p className="text-xs font-semibold uppercase tracking-[0.14em] text-muted-foreground">{optionLabel(OUTREACH_CHANNELS, entry.channel)} · {shortDate(entry.loggedAt)}</p>
                {entry.subject ? <p className="mt-1 font-semibold">{entry.subject}</p> : null}
                <p className="mt-1 whitespace-pre-wrap text-muted-foreground">{entry.body}</p>
              </li>
            ))}
          </ul>
        ) : <p className="text-sm text-muted-foreground">Nothing logged.</p>}
      </section>
    </div>
  );
}

function ResearchForm({ item, canEdit, equipment = false }: { item: OpportunityDetail; canEdit: boolean; equipment?: boolean }) {
  const [state, save, pending] = useActionState(saveRadarResearch, null as RadarActionState);
  const research = item.research;
  const locked = !canEdit || pending;
  return (
    <form action={save} className="space-y-3 rounded-3xl border border-line bg-card p-5">
      <input type="hidden" name="opportunity_id" value={item.id} />
      {state?.message ? <Banner tone={state.ok ? "success" : "error"}>{state.message}</Banner> : null}
      {equipment ? (
        <>
          <Field label="Verified equipment"><Input name="equipment_verified" defaultValue={research?.equipmentVerified.join(", ") ?? ""} disabled={locked} /></Field>
          <Field label="Inferred equipment"><Input name="equipment_inferred" defaultValue={research?.equipmentInferred.join(", ") ?? ""} disabled={locked} /></Field>
          <Field label="Product fit"><Input name="product_fit" defaultValue={research?.productFit.join(", ") ?? ""} disabled={locked} /></Field>
          <Field label="Incumbent"><Input name="incumbent_supplier" defaultValue={research?.incumbentSupplier ?? ""} disabled={locked} /></Field>
          <Field label="Objections"><TextArea name="objections" defaultValue={research?.objections ?? ""} disabled={locked} /></Field>
          <Hidden name="summary" value={research?.summary ?? ""} />
          <Hidden name="buying_signal" value={research?.buyingSignal ?? ""} />
          <Hidden name="next_action" value={research?.nextAction ?? ""} />
          <Hidden name="messaging_angle" value={research?.messagingAngle ?? ""} />
          <Hidden name="personalisation_hook" value={research?.personalisationHook ?? ""} />
          <Hidden name="evidence_quote" value={research?.evidenceQuote ?? ""} />
          <Hidden name="research_notes" value={research?.researchNotes ?? ""} />
        </>
      ) : (
        <>
          <Field label="Summary"><TextArea name="summary" defaultValue={research?.summary ?? ""} disabled={locked} /></Field>
          <Field label="Buying signal"><Input name="buying_signal" defaultValue={research?.buyingSignal ?? ""} disabled={locked} /></Field>
          <Field label="Next action"><Input name="next_action" defaultValue={research?.nextAction ?? ""} disabled={locked} /></Field>
          <Field label="Messaging"><Input name="messaging_angle" defaultValue={research?.messagingAngle ?? ""} disabled={locked} /></Field>
          <Field label="Hook"><Input name="personalisation_hook" defaultValue={research?.personalisationHook ?? ""} disabled={locked} /></Field>
          <Field label="Evidence"><TextArea name="evidence_quote" defaultValue={research?.evidenceQuote ?? ""} disabled={locked} /></Field>
          <Field label="Notes"><TextArea name="research_notes" defaultValue={research?.researchNotes ?? ""} disabled={locked} /></Field>
          <Hidden name="equipment_verified" value={research?.equipmentVerified.join(", ") ?? ""} />
          <Hidden name="equipment_inferred" value={research?.equipmentInferred.join(", ") ?? ""} />
          <Hidden name="product_fit" value={research?.productFit.join(", ") ?? ""} />
          <Hidden name="incumbent_supplier" value={research?.incumbentSupplier ?? ""} />
          <Hidden name="objections" value={research?.objections ?? ""} />
        </>
      )}
      {canEdit ? <Button type="submit" disabled={locked}>Save</Button> : null}
    </form>
  );
}

function Hidden({ name, value }: { name: string; value: string }) {
  return <input type="hidden" name={name} value={value} />;
}

function Fact({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <p className="text-xs font-semibold uppercase tracking-[0.14em] text-muted-foreground">{label}</p>
      <p className="mt-1 text-sm">{value}</p>
    </div>
  );
}
