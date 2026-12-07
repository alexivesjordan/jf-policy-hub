"use client";

import { useState, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { PhotoPicker, type StoredPhoto } from "@/components/field/photo-picker";
import { SignaturePad } from "@/components/field/signature-pad";
import { Choice, YesNo } from "@/components/field/yes-no";
import { Input, TextArea } from "@/components/pulse/ui";
import { createSubcontractorLink, issuePhotoUpload, registerPhotoUpload, saveVisitRisk, submitVisit } from "@/features/field/actions";
import { issueServicePhotoUpload, registerServicePhotoUpload, submitServiceVisit } from "@/features/service/actions";
import { orderKitLines } from "@/lib/installs/kit-lines";
import { FORM_NOTICES, INSTALL_CHECKS, RISK_ITEMS, blankPart, emptyRisk, jobSheetCompleteLine, kitProblem, vehicleChoiceProblem, type KitFulfilment, type OrderLineView, type RiskAnswers, type SheetDraft } from "@/lib/installs/visit-form";
import { Select } from "@/components/pulse/ui";

export type VisitScreen = {
  installId: string;
  token: string | null;
  canInvite: boolean;
  customerName: string;
  siteAddress: string | null;
  contactName: string;
  phone: string;
  address: string;
  orderNo: string;
  startOn: string;
  lines: OrderLineView[];
  vans: { registration: string; name: string | null }[];
  risk: RiskAnswers | null;
  submitted: boolean;
  engineerName: string;
  signatureUrl: string | null;
  signatureFileId: string | null;
  /** Service visits use this sheet and skip the risk step. Installs leave this unset. */
  record?: "install" | "service";
};

const steps = ["Risk", "Sheet", "Photos", "Sign"];

function draftFrom(screen: VisitScreen): SheetDraft {
  const serviceVisit = screen.record === "service";
  return {
    visitType: serviceVisit ? "service" : "install",
    sheetOn: screen.startOn || "",
    returnedOn: "",
    contactName: screen.contactName,
    address: screen.address,
    phone: screen.phone,
    orderNo: screen.orderNo,
    jobNo: screen.orderNo,
    serviceContract: null,
    timeOn: "",
    timeOff: "",
    parkingFee: "",
    service: serviceVisit,
    delivery: false,
    installation: !serviceVisit,
    warranty: false,
    kitAsOrdered: false,
    kitNotes: "",
    kitLines: orderKitLines(screen.lines).map((line) => ({
      code: line.sku,
      description: line.description,
      qty: line.qty == null ? "" : String(line.qty),
      fulfilment: null,
    })),
    lines: [],
    workCarriedOut: "",
    parts: [blankPart()],
    locationOk: null,
    workOk: null,
    siteOk: null,
    floorSheeting: null,
    builtCheckedTag: null,
    dustCover: null,
    engineerName: screen.engineerName,
    vehicleReg: "",
    customerName: screen.customerName,
  };
}

export function VisitFlow({ screen }: { screen: VisitScreen }) {
  const router = useRouter();
  const serviceVisit = screen.record === "service";
  const [step, setStep] = useState(serviceVisit || screen.risk ? 1 : 0);
  const [risk, setRisk] = useState<RiskAnswers>(screen.risk ?? emptyRisk());
  const [concerns, setConcerns] = useState<StoredPhoto[]>([]);
  const [sheet, setSheet] = useState<SheetDraft>(() => draftFrom(screen));
  const [photos, setPhotos] = useState<StoredPhoto[]>([]);
  const [engineerBlob, setEngineerBlob] = useState<Blob | null>(null);
  const [drawEngineer, setDrawEngineer] = useState(!screen.signatureUrl);
  const [customerBlob, setCustomerBlob] = useState<Blob | null>(null);
  const [keepSignature, setKeepSignature] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [ok, setOk] = useState(false);
  const [pending, setPending] = useState(false);
  const [done, setDone] = useState(screen.submitted);
  const [link, setLink] = useState<string | null>(null);
  const [uploads, setUploads] = useState(0);
  const photosBusy = uploads > 0;

  function onUpload(busy: boolean) {
    setUploads((count) => Math.max(0, count + (busy ? 1 : -1)));
  }

  function patch(partial: Partial<SheetDraft>) {
    setSheet((current) => ({ ...current, ...partial }));
  }

  async function saveRisk() {
    setPending(true);
    setMessage(null);
    const result = await saveVisitRisk(screen.installId, screen.token, risk, concerns.map((photo) => photo.id));
    setPending(false);
    setOk(result.ok);
    setMessage(result.message);
    if (result.ok) setStep(1);
  }

  async function finish() {
    if (photosBusy) return;
    const vehicle = vehicleChoiceProblem(sheet.vehicleReg, screen.vans);
    if (vehicle) {
      setOk(false);
      setMessage(vehicle);
      return;
    }
    setPending(true);
    setMessage(null);
    const body = new FormData();
    body.set("installId", screen.installId);
    if (screen.token) body.set("token", screen.token);
    body.set("sheet", JSON.stringify(sheet));
    body.set("photoIds", JSON.stringify(photos.map((photo) => photo.id)));
    if (engineerBlob) body.set("engineerSignature", new File([engineerBlob], "engineer.png", { type: "image/png" }));
    else if (screen.signatureFileId) body.set("engineerSignatureFileId", screen.signatureFileId);
    if (customerBlob) body.set("customerSignature", new File([customerBlob], "customer.png", { type: "image/png" }));
    if (keepSignature) body.set("saveSignature", "yes");
    const result = serviceVisit ? await submitServiceVisit(body) : await submitVisit(body);
    setPending(false);
    setOk(result.ok);
    setMessage(result.message);
    if (result.ok) {
      setDone(true);
      if (serviceVisit) router.refresh();
    }
  }

  if (done) {
    return (
      <div className="space-y-4">
        <h2 className="font-display text-3xl">{jobSheetCompleteLine(screen.orderNo, screen.customerName)}</h2>
        {message ? <p className="text-base">{message}</p> : null}
        {screen.canInvite ? <Invite installId={screen.installId} link={link} onLink={setLink} /> : null}
      </div>
    );
  }

  return (
    <div className="space-y-5 pb-8">
      <p className="text-sm font-semibold text-grey">
        {screen.customerName}
        {screen.siteAddress ? ` · ${screen.siteAddress}` : ""}
      </p>
      <ol className={`grid gap-2 ${serviceVisit ? "grid-cols-3" : "grid-cols-4"}`}>
        {(serviceVisit ? steps.slice(1) : steps).map((label, index) => {
          const target = serviceVisit ? index + 1 : index;
          return (
            <li key={label}>
              <button
                type="button"
                className={`hover-surface min-h-12 w-full rounded-2xl border text-sm font-semibold ${target === step ? "border-red bg-red text-white" : "border-line bg-card text-ink"}`}
                onClick={() => {
                  if (photosBusy && target === 3) return;
                  if (serviceVisit || index === 0 || screen.risk || risk.accessClear != null) setStep(target);
                }}
              >
                {label}
              </button>
            </li>
          );
        })}
      </ol>
      {message ? <p className={`text-sm font-semibold ${ok ? "text-ink" : "text-red"}`}>{message}</p> : null}
      {step === 0 ? (
        <section className="space-y-4">
          <h2 className="font-display text-3xl">Before you start</h2>
          {RISK_ITEMS.map((item) => (
            <YesNo key={item.key} label={item.label} value={risk[item.key]} onChange={(next) => setRisk((current) => ({ ...current, [item.key]: next }))} />
          ))}
          <label className="block space-y-2 text-sm font-semibold">
            Notes
            <TextArea value={risk.notes} onChange={(event) => setRisk((current) => ({ ...current, notes: event.target.value }))} />
          </label>
          <PhotoPicker installId={screen.installId} token={screen.token} kind="concern" photos={concerns} onChange={setConcerns} max={6} label="Photo of a concern" onBusy={onUpload} />
          <button type="button" disabled={pending} onClick={() => void saveRisk()} className="min-h-14 w-full rounded-full bg-red text-base font-semibold text-white hover:bg-red-deep disabled:opacity-60">
            {pending ? "Saving" : "Save and continue"}
          </button>
        </section>
      ) : null}
      {step === 1 ? <SheetStep sheet={sheet} patch={patch} onNext={() => setStep(2)} lockService={serviceVisit} /> : null}
      {step === 2 ? (
        <section className="space-y-4">
          <h2 className="font-display text-3xl">Equipment</h2>
          <PhotoPicker
            installId={screen.installId}
            token={screen.token}
            kind="equipment"
            photos={photos}
            onChange={setPhotos}
            label="Add photos"
            onBusy={onUpload}
            issue={serviceVisit ? issueServicePhotoUpload : issuePhotoUpload}
            register={serviceVisit ? registerServicePhotoUpload : registerPhotoUpload}
          />
          {photosBusy ? <p className="text-sm font-semibold">Wait for the photo upload to finish.</p> : null}
          <button type="button" disabled={photosBusy} onClick={() => setStep(3)} className="min-h-14 w-full rounded-full bg-red text-base font-semibold text-white hover:bg-red-deep disabled:opacity-60">
            Signatures
          </button>
        </section>
      ) : null}
      {step === 3 ? (
        <section className="space-y-4">
          <h2 className="font-display text-3xl">Sign</h2>
          <label className="block space-y-2 text-sm font-semibold">
            Engineer
            <Input value={sheet.engineerName} onChange={(event) => patch({ engineerName: event.target.value })} />
          </label>
          {screen.vans.length === 0 ? (
            <p className="text-base font-semibold">No vans set up. Ask an admin.</p>
          ) : (
            <label className="block space-y-2 text-sm font-semibold">
              Vehicle reg
              <Select value={sheet.vehicleReg} aria-label="Vehicle reg" onChange={(event) => patch({ vehicleReg: event.target.value })}>
                <option value="">Choose</option>
                {screen.vans.map((van) => (
                  <option key={van.registration} value={van.registration}>{van.name ? `${van.registration} · ${van.name}` : van.registration}</option>
                ))}
              </Select>
            </label>
          )}
          {screen.signatureUrl && !drawEngineer ? (
            <div className="space-y-2">
              <div role="img" aria-label="Saved engineer signature" className="h-32 w-full rounded-2xl border border-line bg-white bg-contain bg-center bg-no-repeat" style={{ backgroundImage: `url("${screen.signatureUrl}")` }} />
              <button type="button" className="hover-link min-h-12 text-base font-semibold underline decoration-red" onClick={() => setDrawEngineer(true)}>
                Sign again
              </button>
            </div>
          ) : (
            <div className="space-y-2">
              <p className="text-sm font-semibold">Engineer signature</p>
              <SignaturePad onChange={setEngineerBlob} />
              {!screen.token && engineerBlob ? (
                <label className="flex min-h-12 items-center gap-3 text-base">
                  <input type="checkbox" className="size-5" checked={keepSignature} onChange={(event) => setKeepSignature(event.target.checked)} />
                  Save on my profile
                </label>
              ) : null}
            </div>
          )}
          <label className="block space-y-2 text-sm font-semibold">
            Customer name
            <Input value={sheet.customerName} onChange={(event) => patch({ customerName: event.target.value })} />
          </label>
          <p className="text-sm font-semibold">{FORM_NOTICES.signing}</p>
          <SignaturePad onChange={setCustomerBlob} />
          <p className="text-sm text-grey">{FORM_NOTICES.hours}</p>
          <button type="button" disabled={pending || photosBusy} onClick={() => void finish()} className="min-h-14 w-full rounded-full bg-red text-base font-semibold text-white hover:bg-red-deep disabled:opacity-60">
            {pending ? "Sending" : "Submit"}
          </button>
        </section>
      ) : null}
      {screen.canInvite && step === 0 ? <Invite installId={screen.installId} link={link} onLink={setLink} /> : null}
    </div>
  );
}

function SheetStep({ sheet, patch, onNext, lockService = false }: { sheet: SheetDraft; patch: (partial: Partial<SheetDraft>) => void; onNext: () => void; lockService?: boolean }) {
  function setPart(index: number, partial: Partial<SheetDraft["parts"][number]>) {
    patch({ parts: sheet.parts.map((part, item) => (item === index ? { ...part, ...partial } : part)) });
  }
  function setKit(index: number, fulfilment: KitFulfilment) {
    patch({ kitLines: sheet.kitLines.map((line, item) => (item === index ? { ...line, fulfilment } : line)) });
  }
  const [note, setNote] = useState("");
  const tracked = sheet.kitLines.some((line) => line.code.trim() || line.description.trim());
  return (
    <section className="space-y-4">
      <h2 className="font-display text-3xl">Job sheet</h2>
      {lockService ? null : (
        <div className="grid grid-cols-2 gap-2">
          <Choice label="Install" selected={sheet.visitType === "install"} onClick={() => patch({ visitType: "install", installation: true, service: false })} />
          <Choice label="Service" selected={sheet.visitType === "service"} onClick={() => patch({ visitType: "service", installation: false, service: true })} />
        </div>
      )}
      <Field label="Date"><Input type="date" value={sheet.sheetOn} onChange={(event) => patch({ sheetOn: event.target.value })} /></Field>
      <Field label="Date returned"><Input type="date" value={sheet.returnedOn} onChange={(event) => patch({ returnedOn: event.target.value })} /></Field>
      <Field label="Contact name"><Input value={sheet.contactName} onChange={(event) => patch({ contactName: event.target.value })} /></Field>
      <Field label="Address"><TextArea value={sheet.address} onChange={(event) => patch({ address: event.target.value })} /></Field>
      <Field label="Telephone"><Input inputMode="tel" value={sheet.phone} onChange={(event) => patch({ phone: event.target.value })} /></Field>
      <Field label="Order no."><Input value={sheet.orderNo} onChange={(event) => patch({ orderNo: event.target.value })} /></Field>
      <Field label="Job no."><Input value={sheet.jobNo} onChange={(event) => patch({ jobNo: event.target.value })} /></Field>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Time on site"><Input type="time" value={sheet.timeOn} onChange={(event) => patch({ timeOn: event.target.value })} /></Field>
        <Field label="Time off site"><Input type="time" value={sheet.timeOff} onChange={(event) => patch({ timeOff: event.target.value })} /></Field>
      </div>
      <YesNo label="Service contract" value={sheet.serviceContract} onChange={(next) => patch({ serviceContract: next })} />
      <Field label="Parking fee (£)"><Input inputMode="decimal" value={sheet.parkingFee} onChange={(event) => patch({ parkingFee: event.target.value })} /></Field>
      <YesNo label="Service" value={sheet.service} onChange={(next) => patch({ service: next })} />
      <YesNo label="Delivery" value={sheet.delivery} onChange={(next) => patch({ delivery: next })} />
      <YesNo label="Installation" value={sheet.installation} onChange={(next) => patch({ installation: next })} />
      <YesNo label="Warranty" value={sheet.warranty} onChange={(next) => patch({ warranty: next })} />
      {tracked ? (
        <div className="space-y-3">
          <h3 className="text-base font-semibold">Kit</h3>
          {sheet.kitLines.map((line, index) => line.code.trim() || line.description.trim() ? (
            <div key={`${line.code}-${index}`} className="space-y-2">
              <p className="text-sm font-semibold">{[line.qty ? `${line.qty}×` : "", line.description || line.code].filter(Boolean).join(" ")}</p>
              <div className="grid grid-cols-2 gap-2">
                <Choice label="Installed" selected={line.fulfilment === "installed"} onClick={() => { setKit(index, "installed"); setNote(""); }} />
                <Choice label="To follow" selected={line.fulfilment === "to_follow"} onClick={() => { setKit(index, "to_follow"); setNote(""); }} />
              </div>
            </div>
          ) : null)}
        </div>
      ) : (
        <label className="flex min-h-12 items-start gap-3 text-base font-semibold">
          <input type="checkbox" className="mt-1 size-5" checked={sheet.kitAsOrdered} onChange={(event) => { patch({ kitAsOrdered: event.target.checked }); if (event.target.checked) setNote(""); }} />
          All kit installed as ordered
        </label>
      )}
      <Field label="Anything missing or damaged"><TextArea value={sheet.kitNotes} onChange={(event) => patch({ kitNotes: event.target.value })} /></Field>
      <Field label="Work carried out"><TextArea value={sheet.workCarriedOut} onChange={(event) => patch({ workCarriedOut: event.target.value })} /></Field>
      <div className="space-y-3">
        <h3 className="text-base font-semibold">Parts used</h3>
        {sheet.parts.map((part, index) => (
          <div key={index} className="grid grid-cols-[1fr_1.4fr_4.5rem] gap-2">
            <Input aria-label="Part code" placeholder="Code" value={part.code} onChange={(event) => setPart(index, { code: event.target.value })} />
            <Input aria-label="Part description" placeholder="Description" value={part.description} onChange={(event) => setPart(index, { description: event.target.value })} />
            <Input aria-label="Quantity" inputMode="decimal" value={part.qty} onChange={(event) => setPart(index, { qty: event.target.value })} />
          </div>
        ))}
        <button type="button" className="hover-link min-h-12 text-base font-semibold underline decoration-red" onClick={() => patch({ parts: [...sheet.parts, blankPart()] })}>
          Add part
        </button>
      </div>
      <YesNo label="Satisfied with rig / product location?" value={sheet.locationOk} onChange={(next) => patch({ locationOk: next })} />
      <YesNo label="Customer satisfied with work?" value={sheet.workOk} onChange={(next) => patch({ workOk: next })} />
      <YesNo label="Site left in satisfactory condition?" value={sheet.siteOk} onChange={(next) => patch({ siteOk: next })} />
      <h3 className="text-base font-semibold">Handover</h3>
      {INSTALL_CHECKS.map((item) => (
        <YesNo key={item.key} label={item.label} value={sheet[item.key]} onChange={(next) => patch({ [item.key]: next })} />
      ))}
      {note ? <p className="text-sm font-semibold text-red">{note}</p> : null}
      <button type="button" onClick={() => { const problem = kitProblem(sheet); if (problem) { setNote(problem); return; } onNext(); }} className="min-h-14 w-full rounded-full bg-red text-base font-semibold text-white hover:bg-red-deep">
        Photos
      </button>
    </section>
  );
}

function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <label className="block space-y-2 text-sm font-semibold">
      {label}
      {children}
    </label>
  );
}

function Invite({ installId, link, onLink }: { installId: string; link: string | null; onLink: (path: string | null) => void }) {
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  return (
    <div className="space-y-2 rounded-2xl border border-line bg-card p-4">
      <button
        type="button"
        disabled={pending}
        className="hover-link min-h-12 text-base font-semibold underline decoration-red"
        onClick={() => {
          setPending(true);
          void createSubcontractorLink(installId).then((result) => {
            setPending(false);
            setMessage(result.message);
            onLink(result.path ?? null);
          });
        }}
      >
        Subcontractor link
      </button>
      {message ? <p className="text-sm">{message}</p> : null}
      {link ? <p className="text-sm font-semibold break-all">{link}</p> : null}
    </div>
  );
}
