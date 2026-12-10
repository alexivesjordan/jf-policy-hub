"use client";

import { useActionState, useState, useTransition } from "react";
import { deleteRadarContact, deleteRadarRoute, saveRadarCompany, saveRadarContact, saveRadarRoute } from "@/features/radar/tab-actions";
import type { RadarActionState } from "@/features/radar/actions";
import { CUSTOMER_TYPE_OPTIONS } from "@/features/radar/labels";
import type { ContactRecord, OpportunityDetail } from "@/features/radar/detail";
import { Banner, Button, Field, Input, Select } from "@/components/pulse/ui";

export function CompanyTab({ item, canEdit }: { item: OpportunityDetail; canEdit: boolean }) {
  const [state, save, pending] = useActionState(saveRadarCompany, null as RadarActionState);
  const company = item.company;
  return (
    <div className="space-y-4">
      <section className="space-y-3 rounded-3xl border border-line bg-card p-5">
        <h2 className="text-sm font-semibold">{company?.name || item.companyName || "Company"}</h2>
        {state?.message ? <Banner tone={state.ok ? "success" : "error"}>{state.message}</Banner> : null}
        {company ? (
          <form action={save} className="grid gap-3 sm:grid-cols-2">
            <input type="hidden" name="company_id" value={company.id} />
            <input type="hidden" name="opportunity_id" value={item.id} />
            <Field label="Website"><Input name="website" defaultValue={company.website} disabled={!canEdit || pending} /></Field>
            <Field label="Sector"><Input name="sector" defaultValue={company.sector} disabled={!canEdit || pending} /></Field>
            <Field label="Business type"><Input name="business_type" defaultValue={company.businessType} disabled={!canEdit || pending} /></Field>
            <Field label="Customer type">
              <Select name="customer_type" defaultValue={company.customerType} disabled={!canEdit || pending}>
                <option value="">Choose</option>
                {CUSTOMER_TYPE_OPTIONS.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
              </Select>
            </Field>
            <Field label="City"><Input name="city" defaultValue={company.city} disabled={!canEdit || pending} /></Field>
            <Field label="Region"><Input name="region" defaultValue={company.region} disabled={!canEdit || pending} /></Field>
            <Field label="Country"><Input name="country" defaultValue={company.country} disabled={!canEdit || pending} /></Field>
            {canEdit ? <div className="sm:col-span-2"><Button type="submit" disabled={pending}>Save</Button></div> : null}
          </form>
        ) : (
          <p className="text-sm text-muted-foreground">No company record.</p>
        )}
      </section>
      <section className="space-y-3 rounded-3xl border border-line bg-card p-5">
        <h2 className="text-sm font-semibold">Contacts</h2>
        {item.contacts.length ? item.contacts.map((contact) => (
          <ContactForm key={contact.id} item={item} contact={contact} canEdit={canEdit && contact.origin === "manual"} />
        )) : <p className="text-sm text-muted-foreground">No contacts.</p>}
        {canEdit ? <ContactForm item={item} contact={null} canEdit /> : null}
      </section>
      <section className="space-y-3 rounded-3xl border border-line bg-card p-5">
        <h2 className="text-sm font-semibold">Routes</h2>
        <RouteList item={item} canEdit={canEdit} />
      </section>
    </div>
  );
}

function ContactForm({ item, contact, canEdit }: { item: OpportunityDetail; contact: ContactRecord | null; canEdit: boolean }) {
  const [state, save, pending] = useActionState(saveRadarContact, null as RadarActionState);
  const [note, setNote] = useState<string | null>(null);
  const [busy, start] = useTransition();
  return (
    <form action={save} className="grid gap-3 border-t border-line pt-3 sm:grid-cols-2">
      <input type="hidden" name="opportunity_id" value={item.id} />
      <input type="hidden" name="company_id" value={item.companyId ?? ""} />
      {contact ? <input type="hidden" name="contact_id" value={contact.id} /> : null}
      {state?.message ? <div className="sm:col-span-2"><Banner tone={state.ok ? "success" : "error"}>{state.message}</Banner></div> : null}
      {note ? <p className="text-sm sm:col-span-2" role="status">{note}</p> : null}
      <Field label="Name"><Input name="name" defaultValue={contact?.name ?? ""} disabled={!canEdit || pending} /></Field>
      <Field label="Role"><Input name="role" defaultValue={contact?.role ?? ""} disabled={!canEdit || pending} /></Field>
      <Field label="Email"><Input name="email" defaultValue={contact?.email ?? ""} disabled={!canEdit || pending} /></Field>
      <Field label="Phone"><Input name="phone" defaultValue={contact?.phone ?? ""} disabled={!canEdit || pending} /></Field>
      <Field label="LinkedIn"><Input name="linkedin_url" defaultValue={contact?.linkedinUrl ?? ""} disabled={!canEdit || pending} /></Field>
      <Field label="Source"><Input name="source_url" defaultValue={contact?.sourceUrl ?? ""} disabled={!canEdit || pending} /></Field>
      <Field label="Verification">
        <Select name="verification" defaultValue={contact?.verification ?? "unverified"} disabled={!canEdit || pending}>
          <option value="unverified">Unverified</option>
          <option value="named_only">Named only</option>
          <option value="verified">Verified</option>
        </Select>
      </Field>
      <label className="flex min-h-11 items-center gap-2 text-sm font-semibold">
        <input type="checkbox" name="is_decision_maker" defaultChecked={contact?.decisionMaker} disabled={!canEdit || pending} />
        Decision-maker
      </label>
      {canEdit ? (
        <div className="flex flex-wrap gap-2 sm:col-span-2">
          <Button type="submit" disabled={pending || busy}>{contact ? "Save" : "Add contact"}</Button>
          {contact ? (
            <Button
              type="button"
              variant="danger"
              disabled={pending || busy}
              onClick={() => start(async () => {
                const result = await deleteRadarContact(item.id, contact.id);
                setNote(result?.message ?? null);
              })}
            >
              Delete
            </Button>
          ) : null}
        </div>
      ) : contact && contact.origin !== "manual" ? <p className="text-xs text-muted-foreground sm:col-span-2">Published on the feed.</p> : null}
    </form>
  );
}

function RouteList({ item, canEdit }: { item: OpportunityDetail; canEdit: boolean }) {
  const [state, save, pending] = useActionState(saveRadarRoute, null as RadarActionState);
  const [note, setNote] = useState<string | null>(null);
  const [busy, start] = useTransition();
  return (
    <div className="space-y-3">
      {state?.message ? <Banner tone={state.ok ? "success" : "error"}>{state.message}</Banner> : null}
      {note ? <p className="text-sm" role="status">{note}</p> : null}
      {item.routes.length ? (
        <ul className="space-y-2 text-sm">
          {item.routes.map((route) => (
            <li key={route.id} className="flex items-start justify-between gap-3">
              <span><span className="font-semibold capitalize">{route.kind}</span> · {route.value}</span>
              {canEdit && route.origin === "manual" ? (
                <button type="button" className="hover-chip rounded-full border border-line px-3 py-1 text-xs font-semibold" disabled={busy} onClick={() => start(async () => {
                  const result = await deleteRadarRoute(item.id, route.id);
                  setNote(result?.message ?? null);
                })}>Delete</button>
              ) : null}
            </li>
          ))}
        </ul>
      ) : <p className="text-sm text-muted-foreground">No routes.</p>}
      {canEdit && item.companyId ? (
        <form action={save} className="grid gap-3 border-t border-line pt-3 sm:grid-cols-2">
          <input type="hidden" name="opportunity_id" value={item.id} />
          <input type="hidden" name="company_id" value={item.companyId} />
          <Field label="Route">
            <Select name="kind" defaultValue="email" disabled={pending}>
              <option value="email">Email</option>
              <option value="phone">Phone</option>
              <option value="form">Form</option>
              <option value="portal">Portal</option>
              <option value="social">Social</option>
            </Select>
          </Field>
          <Field label="Value"><Input name="value" disabled={pending} /></Field>
          <Field label="Note"><Input name="note" disabled={pending} /></Field>
          <div className="flex items-end"><Button type="submit" variant="secondary" disabled={pending}>Add route</Button></div>
        </form>
      ) : null}
    </div>
  );
}
