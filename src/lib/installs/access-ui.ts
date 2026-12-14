import { ACCESS_COPY, presentAccessAnswers } from "@/lib/installs/access-form-answers";

export const ACCESS_CHIPS = ["Not sent", "Sent", "Submitted"] as const;
export type AccessChip = (typeof ACCESS_CHIPS)[number];

export const KANBAN_COLUMNS = [
  ["quoting", "Quoting"],
  ["booked", "Booked"],
  ["awaiting_access", "Awaiting access info"],
  ["ready", "Ready"],
  ["completed", "Completed"],
] as const;

export function accessChip(access: {
  sentAt?: string | null;
  submittedAt?: string | null;
  mediaCount?: number | null;
} | null | undefined): AccessChip {
  if (access?.submittedAt) return "Submitted";
  if (access?.sentAt) return "Sent";
  return "Not sent";
}

/** A short charges list cannot be scrolled, so the terms are already read. */
export function termsBoxReady(scrollHeight: number, clientHeight: number, scrolled: boolean) {
  if (scrollHeight <= clientHeight + 12) return true;
  return scrolled;
}

/**
 * True when the end of the charges list is on screen.
 * A list that fits is already read. A longer list is read once the remaining
 * distance is within a few pixels, which is where keyboard End lands.
 */
export function termsScrolledToEnd(scrollHeight: number, clientHeight: number, scrollTop: number) {
  if (scrollHeight <= clientHeight + 8) return true;
  return scrollHeight - scrollTop - clientHeight <= 8;
}

export function kanbanColumn(stage: unknown) {
  const value = String(stage ?? "");
  return KANBAN_COLUMNS.some(([id]) => id === value) ? value : "booked";
}

/** Ready and Awaiting look alike on a card, so the chip names the access state. */
export function kanbanAccessChip(stage: unknown, mediaCount: unknown): "Awaiting form" | "Submitted" | "No photos" | null {
  if (stage === "awaiting_access") return "Awaiting form";
  if (stage !== "ready") return null;
  const count = Number(mediaCount);
  if (Number.isFinite(count) && count === 0) return "No photos";
  return "Submitted";
}

/** First column that has a card. Quoting stays empty until a later phase. */
export function firstFilledKanban(stages: unknown[]) {
  const found = KANBAN_COLUMNS.find(([id]) => stages.some((stage) => kanbanColumn(stage) === id));
  return found?.[0] ?? null;
}

const BASIS_LABELS: Record<string, string> = {
  cost_plus_25: "Cost + 25%",
  additional_installer_time: "Charged as additional installer time",
  at_cost: "At cost",
  tbc: "To be confirmed",
};

/** Plain words for every charges-grid basis, including ones with no rate. */
export function basisText(basis?: string | null) {
  if (!basis) return "";
  return BASIS_LABELS[basis] ?? basis.replaceAll("_", " ");
}

const ANSWER_FIELDS: { keys: string[]; label: string }[] = [
  { keys: ["groundFloor"], label: "Ground floor" },
  { keys: ["floorNumber"], label: "Floor" },
  { keys: ["hasLift"], label: "Lift" },
  { keys: ["levelStepFree"], label: "Step-free" },
  { keys: ["doubleDoorsOrClear", "doubleDoors"], label: "Door clearance" },
  { keys: ["openingWidthMm", "openingWidth"], label: "Opening width mm" },
  { keys: ["openingHeightMm", "openingHeight"], label: "Opening height mm" },
  { keys: ["tailLiftAdjacent", "tailLift"], label: "Tail-lift" },
  { keys: ["dropZone"], label: "Drop zone" },
  { keys: ["startAtEight"], label: ACCESS_COPY.startAtEight },
  { keys: ["earliestStart"], label: ACCESS_COPY.earliestStart },
  { keys: ["roomClear"], label: ACCESS_COPY.roomClear },
  { keys: ["floorFinished"], label: ACCESS_COPY.floorFinished },
  { keys: ["townCentre"], label: "Town centre" },
  { keys: ["siteHoursStart", "hoursStart"], label: "Hours start" },
  { keys: ["siteHoursEnd", "hoursEnd"], label: "Hours end" },
];

export function labelFor(key: string) {
  return ANSWER_FIELDS.find((field) => field.keys.includes(key))?.label ?? key;
}

export function answerText(value: unknown) {
  if (value === true || value === "yes") return "Yes";
  if (value === false || value === "no") return "No";
  if (value == null) return null;
  const text = String(value).trim();
  return text ? text : null;
}

const ANSWER_GROUPS: { title: string; keys: string[] }[] = [
  { title: "Room", keys: ["groundFloor", "floorNumber", "hasLift"] },
  {
    title: "Route",
    keys: ["levelStepFree", "doubleDoorsOrClear", "doubleDoors", "openingWidthMm", "openingWidth", "openingHeightMm", "openingHeight"],
  },
  { title: "Delivery", keys: ["tailLiftAdjacent", "tailLift", "dropZone"] },
  { title: "Arrival", keys: ["startAtEight", "earliestStart", "roomClear", "floorFinished"] },
  { title: "Site", keys: ["townCentre", "siteHoursStart", "hoursStart", "siteHoursEnd", "hoursEnd"] },
];

/** Form order, with empty answers left out. Older combined answers are mapped first. */
export function orderedAnswers(answers: Record<string, unknown> | null | undefined) {
  const source = presentAccessAnswers(answers);
  const used = new Set<string>();
  const rows: { key: string; label: string; text: string }[] = [];
  for (const field of ANSWER_FIELDS) {
    const key = field.keys.find((candidate) => answerText(source[candidate]) != null);
    if (!key) continue;
    used.add(key);
    rows.push({ key, label: field.label, text: answerText(source[key]) ?? "" });
  }
  for (const key of Object.keys(source)) {
    if (used.has(key) || ANSWER_FIELDS.some((field) => field.keys.includes(key))) continue;
    const text = answerText(source[key]);
    if (text == null) continue;
    rows.push({ key, label: key, text });
  }
  return rows;
}

/** Confirmation groups. Answers that do not match a group still appear. */
export function groupedAnswers(answers: Record<string, unknown> | null | undefined) {
  const rows = orderedAnswers(answers);
  const used = new Set<string>();
  const groups = ANSWER_GROUPS.map((group) => {
    const picked = rows.filter((row) => group.keys.includes(row.key));
    for (const row of picked) used.add(row.key);
    return { title: group.title, rows: picked };
  }).filter((group) => group.rows.length > 0);
  const rest = rows.filter((row) => !used.has(row.key));
  if (rest.length > 0) groups.push({ title: "Other", rows: rest });
  return groups;
}

/** Weekends are never working days, so a span only paints Monday to Friday. */
export function installCoversDay(startOn: string, endOn: string, day: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day) || !startOn || !endOn) return false;
  const weekday = new Date(`${day}T12:00:00Z`).getUTCDay();
  if (weekday === 0 || weekday === 6) return false;
  return startOn.slice(0, 10) <= day && endOn.slice(0, 10) >= day;
}
