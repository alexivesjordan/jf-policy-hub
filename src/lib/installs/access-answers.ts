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
  paid: "yes" | "no" | null;
  parkingNotes: string;
  accessPoint: AccessPoint;
  otherMode: "none" | "text";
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

/** First number in a free-text distance. The quoting page treats it as metres. */
export function metresFromDistance(value: string): number | null {
  const match = value.replace(/,/g, "").match(/(\d+(?:\.\d+)?)/);
  if (!match) return null;
  const metres = Number(match[1]);
  if (!Number.isFinite(metres) || metres < 0 || metres > 10000) return null;
  return metres;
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

/** Null when any required answer is missing. Optional parking notes may be blank. */
export function completeAccessAnswers(value: unknown): AccessAnswers | null {
  if (!value || typeof value !== "object") return null;
  const row = value as Record<string, unknown>;
  const groundFloor = yesNo(row.groundFloor);
  const parking = yesNo(row.parking);
  const accessPoint = ACCESS_POINTS.find((point) => point === row.accessPoint) ?? null;
  const otherMode = row.otherMode === "none" || row.otherMode === "text" ? row.otherMode : null;
  if (!groundFloor || !parking || !accessPoint || !otherMode) return null;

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
    otherMode,
    otherText,
  };
}

export function accessFromForm(formData: FormData): AccessAnswers | null {
  return completeAccessAnswers({
    groundFloor: formData.get("accessGround"),
    floorLevel: formData.get("accessFloor"),
    steps: formData.get("accessSteps"),
    equipmentLift: formData.get("accessLift"),
    parking: formData.get("accessParking"),
    distance: formData.get("accessDistance"),
    paid: formData.get("accessPaid"),
    parkingNotes: formData.get("accessParkingNotes"),
    accessPoint: formData.get("accessPoint"),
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
    rows.push({ label: "Distance", value: answers.distance });
    rows.push({ label: "Paid", value: answers.paid === "yes" ? "Yes" : "No" });
    if (answers.parkingNotes) rows.push({ label: "Restrictions", value: answers.parkingNotes });
  }
  rows.push({ label: "Main access", value: accessPointLabel(answers.accessPoint) });
  rows.push({
    label: "Other restrictions",
    value: answers.otherMode === "none" ? "None" : answers.otherText,
  });
  return rows;
}
