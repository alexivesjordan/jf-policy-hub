import { describe, expect, it } from "vitest";
import { draftFromStored } from "@/components/quote-access";
import { accessAnswersSavable, accessFromForm, accessSummary, completeAccessAnswers, isLongCarry, metresFromDistance, parkingDistanceText, parkingIsFree } from "@/lib/installs/access-answers";

const complete = {
  groundFloor: "yes",
  parking: "no",
  accessPoint: "double_door",
  otherMode: "none",
};

function form(fields: Record<string, string>) {
  const data = new FormData();
  for (const [key, value] of Object.entries(fields)) data.set(key, value);
  return data;
}

describe("access answers", () => {
  it("rejects an empty form", () => {
    expect(accessFromForm(new FormData())).toBeNull();
    expect(completeAccessAnswers({})).toBeNull();
  });

  it("accepts the four answers when the site is ground floor with no parking", () => {
    const answers = completeAccessAnswers(complete);
    expect(answers?.groundFloor).toBe("yes");
    expect(answers?.floorLevel).toBeNull();
    expect(answers?.parking).toBe("no");
    expect(answers?.accessPoint).toBe("double_door");
    expect(answers?.otherMode).toBe("none");
    expect(answers?.kitBolted).toBeNull();
    expect(accessAnswersSavable(complete)).toBeNull();
    expect(accessAnswersSavable({ ...complete, kitBolted: "yes" })?.kitBolted).toBe("yes");
  });

  it("requires a floor, a step count, and a lift answer when it is not the ground floor", () => {
    expect(completeAccessAnswers({ ...complete, groundFloor: "no" })).toBeNull();
    expect(completeAccessAnswers({ ...complete, groundFloor: "no", floorLevel: "2" })).toBeNull();
    expect(completeAccessAnswers({ ...complete, groundFloor: "no", floorLevel: "2", steps: "12" })).toBeNull();
    const answers = completeAccessAnswers({ ...complete, groundFloor: "no", floorLevel: "2", steps: "12", equipmentLift: "yes" });
    expect(answers?.floorLevel).toBe(2);
    expect(answers?.steps).toBe(12);
    expect(answers?.equipmentLift).toBe("yes");
  });

  it("asks again for a saved quote that has no lift answer, and does not throw", () => {
    const saved = { ...complete, groundFloor: "no", floorLevel: 45, steps: 0 };
    expect(() => completeAccessAnswers(saved)).not.toThrow();
    expect(completeAccessAnswers(saved)).toBeNull();
    expect(draftFromStored(saved).floorLevel).toBe("45");
    expect(draftFromStored(saved).equipmentLift).toBe("");
    expect(completeAccessAnswers({ ...complete, groundFloor: "yes" })?.equipmentLift).toBeNull();
  });

  it("requires distance and paid parking, and leaves restrictions optional", () => {
    expect(completeAccessAnswers({ ...complete, parking: "yes" })).toBeNull();
    expect(completeAccessAnswers({ ...complete, parking: "yes", distance: "40 m" })).toBeNull();
    const answers = completeAccessAnswers({ ...complete, parking: "yes", distance: "40 m", paid: "yes" });
    expect(answers?.distance).toBe("40 m");
    expect(answers?.paid).toBe("yes");
    expect(answers?.parkingNotes).toBe("");
  });

  it("keeps a saved other-restrictions answer and does not require one", () => {
    expect(completeAccessAnswers({ ...complete, otherMode: "" })?.otherMode).toBeNull();
    expect(completeAccessAnswers({ ...complete, otherMode: "text", otherText: "  " })).toBeNull();
    const kept = completeAccessAnswers({ ...complete, otherMode: "text", otherText: "Timed access" });
    expect(kept?.otherText).toBe("Timed access");
    expect(accessSummary({ ...kept!, kitBolted: "no" }).some((row) => row.label === "Other restrictions")).toBe(false);
    expect(accessSummary({ ...kept!, kitBolted: "no" }).find((row) => row.label === "Does kit need bolting down?")?.value).toBe("No");
  });

  it("shows parking distance in metres and inverts paid parking on screen", () => {
    expect(parkingDistanceText("40")).toBe("40 m");
    expect(parkingDistanceText("about 30m")).toBe("30 m");
    expect(parkingDistanceText("40 metres")).toBe("40 metres");
    expect(metresFromDistance("40")).toBe(40);
    expect(parkingIsFree("yes")).toBe("no");
    expect(parkingIsFree("no")).toBe("yes");
    const answers = completeAccessAnswers({ ...complete, parking: "yes", distance: "40", paid: "yes", kitBolted: "yes" });
    const rows = accessSummary(answers!);
    expect(rows.find((row) => row.label === "Parking distance (metres)")?.value).toBe("40 m");
    expect(rows.find((row) => row.label === "Is parking free?")?.value).toBe("No");
  });

  it("reads the same fields the quote form submits", () => {
    const answers = accessFromForm(form({
      accessGround: "no",
      accessFloor: "1",
      accessSteps: "8",
      accessLift: "no",
      accessParking: "yes",
      accessDistance: "about 30m",
      accessPaid: "no",
      accessParkingNotes: "One-way",
      accessPoint: "fire_exit",
      accessKitBolted: "yes",
      accessOtherMode: "none",
    }));
    expect(answers?.accessPoint).toBe("fire_exit");
    expect(answers?.steps).toBe(8);
    expect(metresFromDistance(answers?.distance ?? "")).toBe(30);
  });

  it("treats no on-site parking, and only a distance over the threshold, as a long carry", () => {
    const upstairs = completeAccessAnswers({ ...complete, parking: "yes", distance: "25 m", paid: "no" });
    expect(upstairs && isLongCarry(upstairs, 25)).toBe(false);
    expect(upstairs && isLongCarry({ ...upstairs, distance: "26m" }, 25)).toBe(true);
    const none = completeAccessAnswers(complete);
    expect(none && isLongCarry(none, 25)).toBe(true);
  });
});
