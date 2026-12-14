/** Customer access-form copy and the stored shape of a new submission. */

export const ACCESS_COPY = {
  startAtEight: "Can the crew start at 8:00?",
  earliestStart: "Earliest start time",
  roomClear: "Will the room be clear on arrival?",
  floorFinished: "Will the floor be finished?",
  openingWidth: "Smallest opening width mm",
} as const;

export type StoredAccessAnswers = {
  groundFloor: boolean;
  floorNumber: number | null;
  hasLift: boolean;
  levelStepFree: boolean;
  doubleDoorsOrClear: boolean;
  openingWidthMm: number | null;
  tailLiftAdjacent: boolean;
  dropZone: string | null;
  startAtEight: boolean;
  earliestStart: string | null;
  roomClear: boolean;
  floorFinished: boolean;
  townCentre: boolean;
  siteHoursStart: string;
  siteHoursEnd: string;
};

export type AccessFormParse =
  | { ok: true; answers: StoredAccessAnswers }
  | { ok: false; message: string };

const YES_NO: { name: string; message: string }[] = [
  { name: "groundFloor", message: "Say whether the room is on the ground floor." },
  { name: "hasLift", message: "Say whether there is a lift." },
  { name: "levelStepFree", message: "Say whether the route is level and step-free." },
  { name: "doubleDoors", message: "Say whether the doors are clear." },
  { name: "tailLift", message: "Say whether a tail-lift lorry can unload next to the entrance." },
  { name: "townCentre", message: "Say whether the site is in a town or city centre." },
];

/** New submissions. Door height is ignored so older rows can keep a stored height. */
export function accessFormFromData(formData: FormData): AccessFormParse {
  const flags: Record<string, boolean> = {};
  for (const field of YES_NO) {
    const value = yesNo(formData.get(field.name));
    if (value == null) return { ok: false, message: field.message };
    flags[field.name] = value === "yes";
  }

  const start = yesNo(formData.get("startAtEight"));
  if (start == null) return { ok: false, message: `Answer ${ACCESS_COPY.startAtEight}` };
  const room = yesNo(formData.get("roomClear"));
  if (room == null) return { ok: false, message: `Answer ${ACCESS_COPY.roomClear}` };
  const floor = yesNo(formData.get("floorFinished"));
  if (floor == null) return { ok: false, message: `Answer ${ACCESS_COPY.floorFinished}` };

  let earliestStart: string | null = null;
  if (start === "no") {
    earliestStart = clock(formData.get("earliestStart"));
    if (!earliestStart) return { ok: false, message: `Add the ${ACCESS_COPY.earliestStart.toLowerCase()}.` };
  }

  const width = optionalMm(formData.get("openingWidth"));
  if (width === "bad") return { ok: false, message: "Opening width needs a whole number of millimetres." };
  const floorNumber = optionalFloor(formData.get("floorNumber"));
  if (floorNumber === "bad") return { ok: false, message: "Floor needs a whole number." };
  const dropZone = textOrNull(formData.get("dropZone"), 300);
  if (dropZone === "bad") return { ok: false, message: "Shorten the drop zone." };
  const hoursStart = clock(formData.get("hoursStart")) ?? "08:00";
  const hoursEnd = clock(formData.get("hoursEnd")) ?? "17:00";
  if (formData.get("hoursStart") && !clock(formData.get("hoursStart"))) {
    return { ok: false, message: "Enter the site start time." };
  }
  if (formData.get("hoursEnd") && !clock(formData.get("hoursEnd"))) {
    return { ok: false, message: "Enter the site finish time." };
  }

  return {
    ok: true,
    answers: {
      groundFloor: flags.groundFloor ?? false,
      floorNumber: flags.groundFloor ? null : floorNumber,
      hasLift: flags.hasLift ?? false,
      levelStepFree: flags.levelStepFree ?? false,
      doubleDoorsOrClear: flags.doubleDoors ?? false,
      openingWidthMm: width,
      tailLiftAdjacent: flags.tailLift ?? false,
      dropZone,
      startAtEight: start === "yes",
      earliestStart,
      roomClear: room === "yes",
      floorFinished: floor === "yes",
      townCentre: flags.townCentre ?? false,
      siteHoursStart: hoursStart,
      siteHoursEnd: hoursEnd,
    },
  };
}

/**
 * Old forms asked one combined start question, then room and floor again.
 * A stored yes with no separate room or floor answers meant all three were yes.
 * A stored no does not guess which part failed. A stored height stays readable.
 */
export function presentAccessAnswers(raw: Record<string, unknown> | null | undefined): Record<string, unknown> {
  if (!raw || typeof raw !== "object") return {};
  const source: Record<string, unknown> = { ...raw };
  const startYes = source.startAtEight === true || source.startAtEight === "yes";
  if (startYes) {
    if (!hasAnswer(source.roomClear)) source.roomClear = true;
    if (!hasAnswer(source.floorFinished)) source.floorFinished = true;
    delete source.earliestStart;
  }
  return source;
}

function hasAnswer(value: unknown) {
  if (value == null) return false;
  if (typeof value === "string" && !value.trim()) return false;
  return true;
}

function yesNo(value: FormDataEntryValue | null) {
  const text = String(value ?? "").trim();
  return text === "yes" || text === "no" ? text : null;
}

function clock(value: FormDataEntryValue | null) {
  const text = String(value ?? "").trim();
  if (!text) return null;
  const match = text.match(/^(\d{2}):(\d{2})(?::\d{2})?$/);
  if (!match) return null;
  const hours = Number(match[1]);
  const minutes = Number(match[2]);
  if (hours > 23 || minutes > 59) return null;
  return `${match[1]}:${match[2]}`;
}

function optionalMm(value: FormDataEntryValue | null): number | null | "bad" {
  const text = String(value ?? "").trim();
  if (!text) return null;
  if (!/^\d+$/.test(text)) return "bad";
  const parsed = Number(text);
  if (parsed < 1 || parsed > 20000) return "bad";
  return parsed;
}

function optionalFloor(value: FormDataEntryValue | null): number | null | "bad" {
  const text = String(value ?? "").trim();
  if (!text) return null;
  if (!/^\d+$/.test(text)) return "bad";
  const parsed = Number(text);
  if (parsed < 1 || parsed > 200) return "bad";
  return parsed;
}

function textOrNull(value: FormDataEntryValue | null, max: number): string | null | "bad" {
  const text = String(value ?? "").trim();
  if (!text) return null;
  if (text.length > max) return "bad";
  return text;
}
