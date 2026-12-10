"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { deleteServiceVisit, lookupServiceOrder, saveServiceVisit } from "@/features/service/actions";
import type { ServicePerson, ServiceVisit } from "@/features/service/queries";
import { Button, Field, Input, TextArea } from "@/components/pulse/ui";
import { Select } from "@/components/pulse/select-field";
import { VISIT_TYPES, type VisitAsset, type VisitDraft, type VisitLine } from "@/lib/service/model";

const emptyLine = (kind: VisitLine["kind"]): VisitLine => ({ kind, sku: "", serial: "", fault: "", parts: "", description: "" });

export function VisitForm({
  visit,
  people,
  vans = [],
  canEdit,
  preset,
}: {
  visit: ServiceVisit | null;
  people: ServicePerson[];
  vans?: ServicePerson[];
  canEdit: boolean;
  preset?: { day?: string; personId?: string; seed?: Partial<VisitDraft> | null };
}) {
  const router = useRouter();
  const seed = visit ? null : preset?.seed ?? null;
  const [customerName, setCustomerName] = useState(visit?.customerName ?? seed?.customerName ?? "");
  const [addressLine1, setAddressLine1] = useState(visit?.addressLine1 ?? seed?.addressLine1 ?? "");
  const [addressLine2, setAddressLine2] = useState(visit?.addressLine2 ?? seed?.addressLine2 ?? "");
  const [city, setCity] = useState(visit?.city ?? seed?.city ?? "");
  const [postcode, setPostcode] = useState(visit?.postcode ?? seed?.postcode ?? "");
  const [contactName, setContactName] = useState(visit?.contactName ?? seed?.contactName ?? "");
  const [contactPhone, setContactPhone] = useState(visit?.contactPhone ?? seed?.contactPhone ?? "");
  const [contactEmail, setContactEmail] = useState(visit?.contactEmail ?? seed?.contactEmail ?? "");
  const [visitType, setVisitType] = useState(visit?.visitType ?? seed?.visitType ?? "repair");
  const [notes, setNotes] = useState(visit?.notes ?? seed?.notes ?? "");
  const [cin7OrderNumber, setCin7OrderNumber] = useState(visit?.cin7OrderNumber ?? seed?.cin7OrderNumber ?? "");
  const [hubspotTicket, setHubspotTicket] = useState(visit?.hubspotTicket ?? seed?.hubspotTicket ?? "");
  const [visitOn, setVisitOn] = useState(visit?.visitOn || seed?.visitOn || preset?.day || "");
  const [maintenancePlanId] = useState(seed?.maintenancePlanId);
  const [windowStart, setWindowStart] = useState(visit?.windowStart ?? "");
  const [windowEnd, setWindowEnd] = useState(visit?.windowEnd ?? "");
  const [durationMinutes, setDurationMinutes] = useState(String(visit?.durationMinutes ?? 60));
  const [assigneeIds, setAssigneeIds] = useState<string[]>(
    visit?.assignees.map((person) => person.id) ?? (preset?.personId ? [preset.personId] : []),
  );
  const [vanIds, setVanIds] = useState<string[]>(visit?.vehicles.map((van) => van.id) ?? []);
  const vehicleChoices = [...vans];
  for (const van of visit?.vehicles ?? []) {
    if (!vehicleChoices.some((choice) => choice.id === van.id)) vehicleChoices.push(van);
  }
  const [lines, setLines] = useState<VisitLine[]>(visit?.lines.length ? visit.lines : [emptyLine("work")]);
  const [assets, setAssets] = useState<VisitAsset[]>(visit?.assets.length ? visit.assets : [{ make: "", model: "", serial: "" }]);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [overlap, setOverlap] = useState<string | null>(null);
  const noticeRef = useRef<HTMLDivElement>(null);

  function draft(): VisitDraft {
    return {
      customerName, addressLine1, addressLine2, city, postcode, contactName, contactPhone, contactEmail,
      visitType, notes, cin7OrderNumber, hubspotTicket, visitOn, windowStart, windowEnd, durationMinutes,
      assigneeIds, vanIds, lines, assets, ...(maintenancePlanId ? { maintenancePlanId } : {}),
    };
  }

  async function lookup() {
    setPending(true);
    setError(null);
    const result = await lookupServiceOrder(cin7OrderNumber);
    setPending(false);
    if (!result.ok) {
      setError(result.message);
      toast.error(result.message);
      return;
    }
    const prefill = result.prefill;
    if (prefill.customerName) setCustomerName(prefill.customerName);
    if (prefill.addressLine1) setAddressLine1(prefill.addressLine1);
    setAddressLine2(prefill.addressLine2);
    setCity(prefill.city);
    if (prefill.postcode) setPostcode(prefill.postcode);
    if (prefill.contactName) setContactName(prefill.contactName);
    if (prefill.contactPhone) setContactPhone(prefill.contactPhone);
    if (prefill.contactEmail) setContactEmail(prefill.contactEmail);
  }

  useEffect(() => {
    if (error || overlap) noticeRef.current?.scrollIntoView({ block: "center" });
  }, [error, overlap]);

  function showFailure(message: string, isOverlap = false) {
    if (isOverlap) {
      setError(null);
      setOverlap(message);
    } else {
      setOverlap(null);
      setError(message);
    }
    toast.error(message);
  }

  async function save(confirmOverlap = false) {
    setPending(true);
    setError(null);
    if (!confirmOverlap) setOverlap(null);
    try {
      const result = await saveServiceVisit(visit?.id ?? null, draft(), confirmOverlap);
      if (!result?.ok) {
        showFailure(result?.message || "That visit could not be saved.", result?.overlap === true);
        return;
      }
      setOverlap(null);
      toast.success(result.message);
      router.push(`/service/visits/${result.id}`);
      router.refresh();
    } catch (caught) {
      showFailure(caught instanceof Error && caught.message ? caught.message : "That visit could not be saved.");
    } finally {
      setPending(false);
    }
  }

  async function remove() {
    if (!visit) return;
    setPending(true);
    setError(null);
    try {
      const result = await deleteServiceVisit(visit.id);
      if (!result?.ok) {
        showFailure(result?.message || "That visit could not be deleted.");
        return;
      }
      router.push("/service");
      router.refresh();
    } catch (caught) {
      showFailure(caught instanceof Error && caught.message ? caught.message : "That visit could not be deleted.");
    } finally {
      setPending(false);
    }
  }

  function patchLine(index: number, patch: Partial<VisitLine>) {
    setLines((current) => current.map((line, item) => (item === index ? { ...line, ...patch } : line)));
  }

  return (
    <form
      className="space-y-6"
      onSubmit={(event) => {
        event.preventDefault();
        void save();
      }}
    >
      <div className="grid gap-4 md:grid-cols-2">
        <Field label="Customer">
          <Input value={customerName} onChange={(event) => setCustomerName(event.target.value)} required disabled={!canEdit} />
        </Field>
        <Field label="Visit type">
          <Select value={visitType} onChange={(event) => setVisitType(event.target.value)} disabled={!canEdit}>
            {VISIT_TYPES.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
          </Select>
        </Field>
        <Field label="Address">
          <Input value={addressLine1} onChange={(event) => setAddressLine1(event.target.value)} required disabled={!canEdit} />
        </Field>
        <Field label="Address line 2">
          <Input value={addressLine2} onChange={(event) => setAddressLine2(event.target.value)} disabled={!canEdit} />
        </Field>
        <Field label="City">
          <Input value={city} onChange={(event) => setCity(event.target.value)} disabled={!canEdit} />
        </Field>
        <Field label="Postcode">
          <Input value={postcode} onChange={(event) => setPostcode(event.target.value)} required disabled={!canEdit} />
        </Field>
        <Field label="Contact">
          <Input value={contactName} onChange={(event) => setContactName(event.target.value)} disabled={!canEdit} />
        </Field>
        <Field label="Phone">
          <Input value={contactPhone} onChange={(event) => setContactPhone(event.target.value)} inputMode="tel" disabled={!canEdit} />
        </Field>
        <Field label="Email">
          <Input value={contactEmail} onChange={(event) => setContactEmail(event.target.value)} inputMode="email" disabled={!canEdit} />
        </Field>
        <Field label="Date">
          <Input type="date" value={visitOn} onChange={(event) => { setOverlap(null); setVisitOn(event.target.value); }} required disabled={!canEdit} />
        </Field>
        <Field label="Duration (minutes)">
          <Input type="number" min={15} max={480} step={15} value={durationMinutes} onChange={(event) => setDurationMinutes(event.target.value)} required disabled={!canEdit} />
        </Field>
        <Field label="Window start">
          <Input type="time" value={windowStart} onChange={(event) => { setOverlap(null); setWindowStart(event.target.value); }} disabled={!canEdit} />
        </Field>
        <Field label="Window end">
          <Input type="time" value={windowEnd} onChange={(event) => { setOverlap(null); setWindowEnd(event.target.value); }} disabled={!canEdit} />
        </Field>
        <Field label="Cin7 order">
          <div className="flex gap-2">
            <Input value={cin7OrderNumber} onChange={(event) => setCin7OrderNumber(event.target.value)} disabled={!canEdit} />
            {canEdit ? <Button type="button" variant="secondary" disabled={pending} onClick={() => void lookup()}>Look up</Button> : null}
          </div>
        </Field>
        <Field label="HubSpot ticket">
          <Input value={hubspotTicket} onChange={(event) => setHubspotTicket(event.target.value)} disabled={!canEdit} />
        </Field>
      </div>
      <Field label="Notes">
        <TextArea value={notes} onChange={(event) => setNotes(event.target.value)} disabled={!canEdit} />
      </Field>
      <fieldset className="space-y-3">
        <legend className="text-sm font-semibold">People</legend>
        <ul className="grid gap-2 sm:grid-cols-2">
          {people.map((person) => (
            <li key={person.id}>
              <label className="flex min-h-11 items-center gap-2 rounded-2xl border border-line px-3">
                <input
                  type="checkbox"
                  checked={assigneeIds.includes(person.id)}
                  disabled={!canEdit}
                  onChange={(event) => {
                    setOverlap(null);
                    setAssigneeIds((current) => event.target.checked ? [...current, person.id] : current.filter((id) => id !== person.id));
                  }}
                />
                <span>{person.name}</span>
              </label>
            </li>
          ))}
        </ul>
      </fieldset>
      <fieldset className="space-y-3">
        <legend className="text-sm font-semibold">Vehicles</legend>
        {vehicleChoices.length === 0 ? <p className="text-sm text-grey">No vehicles</p> : null}
        <ul className="grid gap-2 sm:grid-cols-2">
          {vehicleChoices.map((van) => (
            <li key={van.id}>
              <label className="flex min-h-11 items-center gap-2 rounded-2xl border border-line px-3">
                <input
                  type="checkbox"
                  checked={vanIds.includes(van.id)}
                  disabled={!canEdit}
                  onChange={(event) => {
                    setOverlap(null);
                    setVanIds((current) => event.target.checked ? [...current, van.id] : current.filter((id) => id !== van.id));
                  }}
                />
                <span>{van.name}</span>
              </label>
            </li>
          ))}
        </ul>
      </fieldset>
      <LineGroup title="What's required" lines={lines} kind="work" canEdit={canEdit} onChange={patchLine} onAdd={() => setLines((current) => [...current, emptyLine("work")])} onRemove={(index) => setLines((current) => current.filter((_, item) => item !== index))} />
      {visitType === "swap" ? (
        <>
          <LineGroup title="Kit going out" lines={lines} kind="swap_out" canEdit={canEdit} onChange={patchLine} onAdd={() => setLines((current) => [...current, emptyLine("swap_out")])} onRemove={(index) => setLines((current) => current.filter((_, item) => item !== index))} />
          <LineGroup title="Kit coming back" lines={lines} kind="swap_back" canEdit={canEdit} onChange={patchLine} onAdd={() => setLines((current) => [...current, emptyLine("swap_back")])} onRemove={(index) => setLines((current) => current.filter((_, item) => item !== index))} />
        </>
      ) : null}
      <section className="space-y-3">
        <h2 className="text-sm font-semibold">Equipment</h2>
        {assets.map((asset, index) => (
          <div key={index} className="grid gap-2 rounded-2xl border border-line p-3 md:grid-cols-3">
            <Field label="Make"><Input value={asset.make} disabled={!canEdit} onChange={(event) => setAssets((current) => current.map((item, at) => at === index ? { ...item, make: event.target.value } : item))} /></Field>
            <Field label="Model"><Input value={asset.model} disabled={!canEdit} onChange={(event) => setAssets((current) => current.map((item, at) => at === index ? { ...item, model: event.target.value } : item))} /></Field>
            <Field label="Serial"><Input value={asset.serial} disabled={!canEdit} onChange={(event) => setAssets((current) => current.map((item, at) => at === index ? { ...item, serial: event.target.value } : item))} /></Field>
          </div>
        ))}
        {canEdit ? <Button type="button" variant="secondary" onClick={() => setAssets((current) => [...current, { make: "", model: "", serial: "" }])}>Add equipment</Button> : null}
      </section>
      {canEdit ? (
        <div className="space-y-3">
          {error || overlap ? (
            <div ref={noticeRef} className="rounded-2xl border border-line bg-card p-4" role="alert">
              <p className={error ? "text-sm font-semibold text-red" : "font-semibold"}>{error ?? overlap}</p>
              {overlap ? (
                <div className="mt-3 flex flex-wrap gap-2">
                  <Button type="button" disabled={pending} onClick={() => void save(true)}>Keep this time</Button>
                  <Button type="button" variant="secondary" disabled={pending} onClick={() => setOverlap(null)}>Cancel</Button>
                </div>
              ) : null}
            </div>
          ) : null}
          <div className="flex flex-wrap gap-2">
            <Button type="submit" disabled={pending}>{pending ? "Saving" : "Save"}</Button>
            {visit ? <Button type="button" variant="danger" disabled={pending} onClick={() => void remove()}>Delete</Button> : null}
          </div>
        </div>
      ) : null}
    </form>
  );
}

function LineGroup({
  title,
  lines,
  kind,
  canEdit,
  onChange,
  onAdd,
  onRemove,
}: {
  title: string;
  lines: VisitLine[];
  kind: VisitLine["kind"];
  canEdit: boolean;
  onChange: (index: number, patch: Partial<VisitLine>) => void;
  onAdd: () => void;
  onRemove: (index: number) => void;
}) {
  const shown = lines.map((line, index) => ({ line, index })).filter((item) => item.line.kind === kind);
  return (
    <section className="space-y-3">
      <h2 className="text-sm font-semibold">{title}</h2>
      {shown.length === 0 ? <p className="text-sm text-grey">None</p> : null}
      {shown.map(({ line, index }) => (
        <div key={index} className="grid gap-2 rounded-2xl border border-line p-3 md:grid-cols-2">
          <Field label="SKU"><Input value={line.sku} disabled={!canEdit} onChange={(event) => onChange(index, { sku: event.target.value })} /></Field>
          <Field label="Serial"><Input value={line.serial} disabled={!canEdit} onChange={(event) => onChange(index, { serial: event.target.value })} /></Field>
          <Field label="Fault"><Input value={line.fault} disabled={!canEdit} onChange={(event) => onChange(index, { fault: event.target.value })} /></Field>
          <Field label="Parts"><Input value={line.parts} disabled={!canEdit} onChange={(event) => onChange(index, { parts: event.target.value })} /></Field>
          {canEdit ? <Button type="button" variant="ghost" onClick={() => onRemove(index)}>Remove</Button> : null}
        </div>
      ))}
      {canEdit ? <Button type="button" variant="secondary" onClick={onAdd}>Add line</Button> : null}
    </section>
  );
}
