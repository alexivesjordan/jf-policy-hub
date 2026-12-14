import { readFileSync } from "node:fs";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { AccessAnswerSummary } from "@/components/access-summary";
import { ACCESS_COPY, accessFormFromData, presentAccessAnswers } from "@/lib/installs/access-form-answers";
import { groupedAnswers, orderedAnswers } from "@/lib/installs/access-ui";

function filledForm(overrides: Record<string, string> = {}) {
  const data = new FormData();
  const values: Record<string, string> = {
    groundFloor: "no",
    floorNumber: "2",
    hasLift: "yes",
    levelStepFree: "no",
    doubleDoors: "yes",
    openingWidth: "1400",
    openingHeight: "1950",
    tailLift: "yes",
    dropZone: "Front car park",
    startAtEight: "no",
    earliestStart: "09:30",
    roomClear: "yes",
    floorFinished: "no",
    townCentre: "no",
    hoursStart: "08:00",
    hoursEnd: "17:00",
    ...overrides,
  };
  for (const [key, value] of Object.entries(values)) data.set(key, value);
  return data;
}

describe("access form answers", () => {
  it("requires the earliest start when the crew cannot start at 8:00", () => {
    const missing = accessFormFromData(filledForm({ earliestStart: "" }));
    expect(missing.ok).toBe(false);
    if (!missing.ok) expect(missing.message).toMatch(/earliest start time/i);

    const bad = accessFormFromData(filledForm({ earliestStart: "nine" }));
    expect(bad.ok).toBe(false);

    const saved = accessFormFromData(filledForm());
    expect(saved.ok).toBe(true);
    if (!saved.ok) return;
    expect(saved.answers.startAtEight).toBe(false);
    expect(saved.answers.earliestStart).toBe("09:30");
    expect(saved.answers.roomClear).toBe(true);
    expect(saved.answers.floorFinished).toBe(false);
    expect(saved.answers.openingWidthMm).toBe(1400);
    expect(saved.answers).not.toHaveProperty("openingHeightMm");
    expect(saved.answers).not.toHaveProperty("openingHeight");
  });

  it("drops an earliest time when the crew can start at 8:00", () => {
    const saved = accessFormFromData(filledForm({ startAtEight: "yes", earliestStart: "10:00", groundFloor: "yes" }));
    expect(saved.ok).toBe(true);
    if (!saved.ok) return;
    expect(saved.answers.earliestStart).toBeNull();
    expect(saved.answers.floorNumber).toBeNull();
  });

  it("rejects a missing arrival answer and a bad width", () => {
    const room = accessFormFromData(filledForm({ roomClear: "" }));
    expect(room.ok).toBe(false);
    if (!room.ok) expect(room.message).toContain(ACCESS_COPY.roomClear);

    const width = accessFormFromData(filledForm({ openingWidth: "wide" }));
    expect(width.ok).toBe(false);
  });

  it("maps an old combined yes onto room and floor, and keeps a stored height", () => {
    const combined = presentAccessAnswers({ startAtEight: true, openingHeightMm: 1950, dropZone: "Side gate" });
    expect(combined.roomClear).toBe(true);
    expect(combined.floorFinished).toBe(true);
    expect(combined.openingHeightMm).toBe(1950);
    expect(combined.earliestStart).toBeUndefined();

    const separate = presentAccessAnswers({ startAtEight: true, roomClear: false, floorFinished: true });
    expect(separate.roomClear).toBe(false);
    expect(separate.floorFinished).toBe(true);

    const declined = presentAccessAnswers({ startAtEight: false, siteHoursStart: "08:00" });
    expect(declined.roomClear).toBeUndefined();
    expect(declined.floorFinished).toBeUndefined();
    expect(declined.earliestStart).toBeUndefined();
    expect(declined.siteHoursStart).toBe("08:00");
  });

  it("shows every submitted answer on the confirmation, including a historic height", () => {
    const answers = {
      groundFloor: false,
      floorNumber: 2,
      hasLift: true,
      levelStepFree: false,
      doubleDoorsOrClear: true,
      openingWidthMm: 1400,
      openingHeightMm: 1950,
      tailLiftAdjacent: true,
      dropZone: "Front car park",
      startAtEight: false,
      earliestStart: "09:30",
      roomClear: true,
      floorFinished: false,
      townCentre: false,
      siteHoursStart: "08:00",
      siteHoursEnd: "17:00",
      loadingBay: "North",
    };
    const labels = orderedAnswers(answers).map((row) => row.label);
    expect(labels).toEqual([
      "Ground floor",
      "Floor",
      "Lift",
      "Step-free",
      "Door clearance",
      "Opening width mm",
      "Opening height mm",
      "Tail-lift",
      "Drop zone",
      ACCESS_COPY.startAtEight,
      ACCESS_COPY.earliestStart,
      ACCESS_COPY.roomClear,
      ACCESS_COPY.floorFinished,
      "Town centre",
      "Hours start",
      "Hours end",
      "loadingBay",
    ]);
    const html = renderToStaticMarkup(createElement(AccessAnswerSummary, { name: "Pat Example", answers }));
    for (const label of labels) expect(html).toContain(label);
    expect(html).toContain("Pat Example");
    expect(html).toContain("1950");
    expect(html).toContain("09:30");
    expect(html).toContain("Room");
    expect(html).toContain("Arrival");
    expect(html).toContain("break-words");
    expect(groupedAnswers(answers).some((group) => group.title === "Other")).toBe(true);
  });

  it("leaves height off the customer form", () => {
    const source = readFileSync(new URL("../../../src/components/access-form.tsx", import.meta.url), "utf8");
    expect(source).not.toContain('name="openingHeight"');
    expect(source).not.toContain("Height mm");
    expect(source).toContain("ACCESS_COPY.openingWidth");
    expect(source).toContain("ACCESS_COPY.startAtEight");
    expect(source).toContain("ACCESS_COPY.roomClear");
    expect(source).toContain("ACCESS_COPY.floorFinished");
    expect(source).toContain("hover-chip");
    expect(source).not.toContain("with the room clear and the floor finished");
  });
});
