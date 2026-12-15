/** Site access captured on the install quote. The customer's form still collects the detail. */

export const ACCESS_POINTS = ["single_door", "double_door", "fire_exit"] as const;

export type AccessPoint = (typeof ACCESS_POINTS)[number];

export type AccessAnswers = {
  groundFloor: "yes" | "no";
  floorLevel: number | null;
  steps: number | null;
  /** Required when the site is not on the ground floor. Null on the ground floor. */
  equipmentLift: "yes" | "no" | null;
  parking: "yes" | "no";
  distance: string;
  /** Stored meaning is "the customer pays for parking". The screen asks "Is parking free?" */
  paid: "yes" | "no" | null;
  parkingNotes: string;
  accessPoint: AccessPoint;
  /** Required to save. Null on a quote saved before the question existed. */
  kitBolted: "yes" | "no" | null;
  /** Kept when an older quote still has it. The form no longer collects it. */
  otherMode: "none" | "text" | null;
  otherText: string;
};

const ACCESS_LABEL: Record<AccessPoint, string> = {
  single_door: "Single door",
  double_door: "Double door",
  fire_exit: "Fire exit",
};

export function accessPointLabel(point: AccessPoint) {
  return ACCESS_LABEL[point];
}

/** First number in a free-text distance. Quoting, the long-carry price, and install days treat it as metres. */
export function metresFromDistance(value: string): number | null {
  const match = value.replace(/,/g, "").match(/(\d+(?:\.\d+)?)/);
  if (!match) return null;
  const metres = Number(match[1]);
  if (!Number.isFinite(metres) || metres < 0 || metres > 10000) return null;
  return metres;
}

/** Prints the parsed metres. A value that already says metres is left as typed. */
export function parkingDistanceText(value: string) {
  const metres = metresFromDistance(value);
  const trimmed = value.trim();
  if (metres == null) return trimmed;
  if (/\b(?:m|metre|metres|meter|meters)\b/i.test(trimmed)) return trimmed;
  return `${metres} m`;
}

/** `paid` yes means the customer pays. This is the question shown on the quote. */
export function parkingIsFree(paid: "yes" | "no" | null): "yes" | "no" | null {
  if (paid === "yes") return "no";
  if (paid === "no") return "yes";
  return null;
}

/** No on-site parking, or a parsed distance above the threshold. An equal distance is not long. */
export function isLongCarry(answers: AccessAnswers, thresholdM: number) {
  if (answers.parking === "no") return true;
  const metres = metresFromDistance(answers.distance);
  return metres != null && metres > thresholdM;
}

function wholeNumber(value: unknown, max = 500): number | null {
  const text = typeof value === "number" && Number.isInteger(value) ? String(value) : String(value ?? "").trim();
  if (!/^\d+$/.test(text)) return null;
  const number = Number(text);
  if (!Number.isInteger(number) || number > max) return null;
  return number;
}

function yesNo(value: unknown): "yes" | "no" | null {
  return value === "yes" || value === "no" ? value : null;
}

/** Null when a required answer is missing. Kit bolting and other restrictions may be absent on an older quote. */
export function completeAccessAnswers(value: unknown): AccessAnswers | null {
  if (!value || typeof value !== "object") return null;
  const row = value as Record<string, unknown>;
  const groundFloor = yesNo(row.groundFloor);
  const parking = yesNo(row.parking);
  const accessPoint = ACCESS_POINTS.find((point) => point === row.accessPoint) ?? null;
  const otherMode = row.otherMode === "none" || row.otherMode === "text" ? row.otherMode : null;
  if (!groundFloor || !parking || !accessPoint) return null;

  let floorLevel: number | null = null;
  let steps: number | null = null;
  let equipmentLift: "yes" | "no" | null = null;
  if (groundFloor === "no") {
    floorLevel = wholeNumber(row.floorLevel);
    steps = wholeNumber(row.steps);
    equipmentLift = yesNo(row.equipmentLift);
    if (floorLevel == null || floorLevel < 1 || steps == null || !equipmentLift) return null;
  }

  let distance = "";
  let paid: "yes" | "no" | null = null;
  let parkingNotes = "";
  if (parking === "yes") {
    distance = String(row.distance ?? "").trim();
    paid = yesNo(row.paid);
    parkingNotes = String(row.parkingNotes ?? "").trim();
    if (!distance || distance.length > 120 || !paid) return null;
    if (parkingNotes.length > 500) return null;
  }

  const otherText = otherMode === "text" ? String(row.otherText ?? "").trim() : "";
  if (otherMode === "text" && (!otherText || otherText.length > 500)) return null;
  const kitBolted = yesNo(row.kitBolted);

  return {
    groundFloor,
    floorLevel,
    steps,
    equipmentLift,
    parking,
    distance,
    paid,
    parkingNotes,
    accessPoint,
    kitBolted,
    otherMode,
    otherText,
  };
}

/** Same as a stored quote, and the bolting question has been answered. */
export function accessAnswersSavable(value: unknown): AccessAnswers | null {
  const parsed = completeAccessAnswers(value);
  if (!parsed?.kitBolted) return null;
  return parsed;
}

export function accessFromForm(formData: FormData): AccessAnswers | null {
  return accessAnswersSavable({
    groundFloor: formData.get("accessGround"),
    floorLevel: formData.get("accessFloor"),
    steps: formData.get("accessSteps"),
    equipmentLift: formData.get("accessLift"),
    parking: formData.get("accessParking"),
    distance: formData.get("accessDistance"),
    paid: formData.get("accessPaid"),
    parkingNotes: formData.get("accessParkingNotes"),
    accessPoint: formData.get("accessPoint"),
    kitBolted: formData.get("accessKitBolted"),
    otherMode: formData.get("accessOtherMode"),
    otherText: formData.get("accessOther"),
  });
}

export type AccessSummaryRow = { label: string; value: string };

export function accessSummary(answers: AccessAnswers): AccessSummaryRow[] {
  const rows: AccessSummaryRow[] = [
    { label: "Ground floor", value: answers.groundFloor === "yes" ? "Yes" : "No" },
  ];
  if (answers.groundFloor === "no") {
    rows.push({ label: "Floor", value: String(answers.floorLevel) });
    rows.push({ label: "Steps", value: String(answers.steps) });
    rows.push({ label: "Lift suitable for equipment?", value: answers.equipmentLift === "yes" ? "Yes" : "No" });
  }
  rows.push({ label: "Parking on site", value: answers.parking === "yes" ? "Yes" : "No" });
  if (answers.parking === "yes") {
    rows.push({ label: "Parking distance (metres)", value: parkingDistanceText(answers.distance) });
    rows.push({ label: "Is parking free?", value: parkingIsFree(answers.paid) === "yes" ? "Yes" : "No" });
    if (answers.parkingNotes) rows.push({ label: "Restrictions", value: answers.parkingNotes });
  }
  rows.push({ label: "Main access", value: accessPointLabel(answers.accessPoint) });
  if (answers.kitBolted) {
    rows.push({ label: "Does kit need bolting down?", value: answers.kitBolted === "yes" ? "Yes" : "No" });
  }
  return rows;
}
