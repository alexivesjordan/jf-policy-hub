"use client";

import { useState, type ReactNode } from "react";
import { Clipboard } from "lucide-react";
import {
  accessSummary,
  completeAccessAnswers,
  type AccessAnswers,
  type AccessPoint,
} from "@/lib/installs/access-answers";
import { accessEmailText } from "@/lib/installs/access-email-clipboard";
import { kitForAccess } from "@/lib/installs/access-kit";
import type { AccessPriceLine } from "@/lib/installs/access-price";
import { choiceOffClass, choiceOnClass } from "@/lib/hover-classes";

export type AccessDraft = {
  groundFloor: "" | "yes" | "no";
  floorLevel: string;
  steps: string;
  equipmentLift: "" | "yes" | "no";
  parking: "" | "yes" | "no";
  distance: string;
  paid: "" | "yes" | "no";
  parkingNotes: string;
  accessPoint: "" | AccessPoint;
  otherMode: "" | "none" | "text";
  otherText: string;
};

export const EMPTY_ACCESS: AccessDraft = {
  groundFloor: "",
  floorLevel: "",
  steps: "",
  equipmentLift: "",
  parking: "",
  distance: "",
  paid: "",
  parkingNotes: "",
  accessPoint: "",
  otherMode: "",
  otherText: "",
};

function yesNoDraft(value: unknown): "" | "yes" | "no" {
  return value === "yes" || value === "no" ? value : "";
}

/** Keeps a saved quote on screen. A missing lift stays blank so the form asks for it. */
export function draftFromStored(value: unknown): AccessDraft {
  const complete = completeAccessAnswers(value);
  if (complete) return draftFromAccess(complete);
  if (!value || typeof value !== "object") return { ...EMPTY_ACCESS };
  const row = value as Record<string, unknown>;
  const groundFloor = yesNoDraft(row.groundFloor);
  const parking = yesNoDraft(row.parking);
  const accessPoint = (["single_door", "double_door", "fire_exit"] as const).find((point) => point === row.accessPoint) ?? "";
  const otherMode = row.otherMode === "none" || row.otherMode === "text" ? row.otherMode : "";
  return {
    groundFloor,
    floorLevel: groundFloor === "no" && row.floorLevel != null ? String(row.floorLevel) : "",
    steps: groundFloor === "no" && row.steps != null ? String(row.steps) : "",
    equipmentLift: groundFloor === "no" ? yesNoDraft(row.equipmentLift) : "",
    parking,
    distance: parking === "yes" ? String(row.distance ?? "") : "",
    paid: parking === "yes" ? yesNoDraft(row.paid) : "",
    parkingNotes: parking === "yes" ? String(row.parkingNotes ?? "") : "",
    accessPoint,
    otherMode,
    otherText: otherMode === "text" ? String(row.otherText ?? "") : "",
  };
}

export function draftFromAccess(answers: AccessAnswers | null | undefined): AccessDraft {
  if (!answers) return EMPTY_ACCESS;
  return {
    groundFloor: answers.groundFloor,
    floorLevel: answers.floorLevel == null ? "" : String(answers.floorLevel),
    steps: answers.steps == null ? "" : String(answers.steps),
    equipmentLift: answers.equipmentLift ?? "",
    parking: answers.parking,
    distance: answers.distance,
    paid: answers.paid ?? "",
    parkingNotes: answers.parkingNotes,
    accessPoint: answers.accessPoint,
    otherMode: answers.otherMode,
    otherText: answers.otherText,
  };
}

function money(value: number) {
  return new Intl.NumberFormat("en-GB", { style: "currency", currency: "GBP" }).format(value);
}

export function QuoteAccessFields({
  draft,
  onChange,
  repName,
  customerName,
  installDate,
  longCarryThresholdM,
  showKit = true,
}: {
  draft: AccessDraft;
  onChange: (next: AccessDraft) => void;
  repName: string;
  customerName: string;
  installDate: string;
  longCarryThresholdM: number;
  showKit?: boolean;
}) {
  const parsed = completeAccessAnswers(draft);
  const kit = parsed ? kitForAccess(parsed, longCarryThresholdM) : [];
  function patch(partial: Partial<AccessDraft>) {
    onChange({ ...draft, ...partial });
  }

  return (
    <section className="space-y-3 rounded-3xl border border-line bg-card px-4 py-4">
      <div className="flex items-center justify-between gap-3">
        <h2 className="text-sm font-semibold">Site access</h2>
        <CopyAccessEmail repName={repName} customerName={customerName} installDate={installDate} />
      </div>
      <input type="hidden" name="accessGround" value={draft.groundFloor} />
      <input type="hidden" name="accessFloor" value={draft.groundFloor === "no" ? draft.floorLevel : ""} />
      <input type="hidden" name="accessSteps" value={draft.groundFloor === "no" ? draft.steps : ""} />
      <input type="hidden" name="accessLift" value={draft.groundFloor === "no" ? draft.equipmentLift : ""} />
      <input type="hidden" name="accessParking" value={draft.parking} />
      <input type="hidden" name="accessDistance" value={draft.parking === "yes" ? draft.distance : ""} />
      <input type="hidden" name="accessPaid" value={draft.parking === "yes" ? draft.paid : ""} />
      <input type="hidden" name="accessParkingNotes" value={draft.parking === "yes" ? draft.parkingNotes : ""} />
      <input type="hidden" name="accessPoint" value={draft.accessPoint} />
      <input type="hidden" name="accessOtherMode" value={draft.otherMode} />
      <input type="hidden" name="accessOther" value={draft.otherMode === "text" ? draft.otherText : ""} />
      <div className="grid gap-3 md:grid-cols-2">
        <Choice
          label="Ground floor"
          value={draft.groundFloor}
          options={[["yes", "Yes"], ["no", "No"]]}
          onChange={(groundFloor) => patch({ groundFloor: groundFloor as AccessDraft["groundFloor"] })}
        />
        <Choice
          label="Parking on site"
          value={draft.parking}
          options={[["yes", "Yes"], ["no", "No"]]}
          onChange={(parking) => patch({ parking: parking as AccessDraft["parking"] })}
        />
      </div>
      {draft.groundFloor === "no" ? (
        <div className="space-y-3">
          <div className="grid gap-3 sm:grid-cols-2">
            <Labelled label="Floor">
              <input className={controlClass} inputMode="numeric" value={draft.floorLevel} onChange={(event) => patch({ floorLevel: event.target.value })} />
            </Labelled>
            <Labelled label="Steps">
              <input className={controlClass} inputMode="numeric" value={draft.steps} onChange={(event) => patch({ steps: event.target.value })} />
            </Labelled>
          </div>
          <Choice
            label="Lift suitable for equipment?"
            value={draft.equipmentLift}
            options={[["yes", "Yes"], ["no", "No"]]}
            onChange={(equipmentLift) => patch({ equipmentLift: equipmentLift as AccessDraft["equipmentLift"] })}
          />
        </div>
      ) : null}
      {draft.parking === "yes" ? (
        <div className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_auto]">
          <Labelled label="Distance">
            <input className={controlClass} value={draft.distance} onChange={(event) => patch({ distance: event.target.value })} />
          </Labelled>
          <Choice
            label="Paid"
            value={draft.paid}
            options={[["yes", "Yes"], ["no", "No"]]}
            onChange={(paid) => patch({ paid: paid as AccessDraft["paid"] })}
          />
        </div>
      ) : null}
      {draft.parking === "yes" ? (
        <Labelled label="Restrictions">
          <input className={controlClass} value={draft.parkingNotes} onChange={(event) => patch({ parkingNotes: event.target.value })} />
        </Labelled>
      ) : null}
      <Choice
        label="Main access"
        value={draft.accessPoint}
        options={[["single_door", "Single door"], ["double_door", "Double door"], ["fire_exit", "Fire exit"]]}
        onChange={(accessPoint) => patch({ accessPoint: accessPoint as AccessDraft["accessPoint"] })}
      />
      <div className="space-y-1.5">
        <span className="block text-sm font-semibold">Other restrictions</span>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            aria-pressed={draft.otherMode === "none"}
            className={draft.otherMode === "none" ? choiceOn : choiceOff}
            onClick={() => patch({ otherMode: draft.otherMode === "none" ? "" : "none", otherText: "" })}
          >
            None
          </button>
          {draft.otherMode !== "none" ? (
            <input
              className={`${controlClass} min-w-0 flex-1`}
              value={draft.otherText}
              onChange={(event) => patch({ otherMode: event.target.value.trim() ? "text" : "", otherText: event.target.value })}
            />
          ) : null}
        </div>
      </div>
      {showKit && kit.length > 0 ? (
        <p className="text-sm">
          <span className="font-semibold">Kit to bring.</span> {kit.join(", ")}
        </p>
      ) : null}
    </section>
  );
}

export function SavedAccess({
  answers,
  kit,
  lines = [],
}: {
  answers: AccessAnswers;
  kit: string[];
  lines?: AccessPriceLine[];
}) {
  const rows = accessSummary(answers);
  return (
    <section className="space-y-4">
      <div className="rounded-3xl border border-line bg-card px-5 py-4">
        <h2 className="font-display text-2xl">Site access</h2>
        <dl className="mt-2 space-y-1 text-sm">
          {rows.map((row) => (
            <div key={row.label} className="flex items-baseline justify-between gap-3">
              <dt className="text-grey">{row.label}</dt>
              <dd className="text-right font-semibold">{row.value}</dd>
            </div>
          ))}
        </dl>
        <p className="mt-3 text-sm">
          <span className="font-semibold">Kit to bring.</span> {kit.length ? kit.join(", ") : "None"}
        </p>
      </div>
      {lines.length > 0 ? (
        <div className="rounded-3xl border border-line bg-card px-5 py-4">
          <h2 className="font-display text-2xl">Access</h2>
          <ul className="mt-2 space-y-1 text-sm">
            {lines.map((line) => (
              <li key={line.id} className="flex items-baseline justify-between gap-3">
                <span>{line.label}</span>
                <span className="font-semibold">{money(line.amount)}</span>
              </li>
            ))}
          </ul>
        </div>
      ) : null}
    </section>
  );
}

function CopyAccessEmail({
  repName,
  customerName,
  installDate,
}: {
  repName: string;
  customerName: string;
  installDate: string;
}) {
  const [copied, setCopied] = useState(false);

  async function copy() {
    const text = accessEmailText({ customerName, installDate, repName });
    await navigator.clipboard.writeText(text);
    setCopied(true);
    window.setTimeout(() => setCopied(false), 2000);
  }

  return (
    <span className="inline-flex items-center gap-2">
      {copied ? <span role="status" className="text-sm font-semibold">Copied</span> : null}
      <button
        type="button"
        title="Copy access email to clipboard"
        aria-label="Copy access email to clipboard"
        className="hover-chip inline-flex size-9 items-center justify-center rounded-full border border-line bg-card text-foreground"
        onClick={() => void copy()}
      >
        <Clipboard className="size-4" aria-hidden="true" />
      </button>
    </span>
  );
}

const controlClass = "h-11 w-full rounded-2xl border border-line bg-field px-3 text-base text-ink";
const choiceOn = `${choiceOnClass} min-h-9 rounded-full px-3 text-sm font-semibold`;
const choiceOff = `${choiceOffClass} min-h-9 rounded-full px-3 text-sm font-semibold`;

function Labelled({ label, children }: { label: string; children: ReactNode }) {
  return (
    <label className="block space-y-1.5">
      <span className="block text-sm font-semibold">{label}</span>
      {children}
    </label>
  );
}

function Choice({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: string;
  options: [string, string][];
  onChange: (value: string) => void;
}) {
  return (
    <div className="space-y-1.5">
      <span className="block text-sm font-semibold">{label}</span>
      <div role="group" aria-label={label} className="inline-flex flex-wrap rounded-full border border-line bg-field p-0.5">
        {options.map(([option, text]) => (
          <button
            key={option}
            type="button"
            aria-pressed={value === option}
            className={value === option ? choiceOn : choiceOff}
            onClick={() => onChange(option)}
          >
            {text}
          </button>
        ))}
      </div>
    </div>
  );
}
