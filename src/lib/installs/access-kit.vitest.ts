import { describe, expect, it } from "vitest";
import { completeAccessAnswers, type AccessAnswers } from "@/lib/installs/access-answers";
import { ACCESS_KIT_RULES, kitForAccess } from "@/lib/installs/access-kit";

function answers(patch: Record<string, unknown>): AccessAnswers {
  const parsed = completeAccessAnswers({
    groundFloor: "yes",
    parking: "yes",
    distance: "5 m",
    paid: "no",
    accessPoint: "double_door",
    otherMode: "none",
    ...patch,
  });
  if (!parsed) throw new Error("fixture answers were incomplete");
  return parsed;
}

describe("kit to bring", () => {
  it("lists nothing for an easy ground-floor double door", () => {
    expect(kitForAccess(answers({}), 25)).toEqual([]);
  });

  it("brings coverings for a single door or a fire exit", () => {
    expect(kitForAccess(answers({ accessPoint: "single_door" }), 25)).toEqual(["Protective coverings"]);
    expect(kitForAccess(answers({ accessPoint: "fire_exit" }), 25)).toEqual(["Protective coverings"]);
  });

  it("brings a pallet truck for a long carry or no on-site parking", () => {
    expect(kitForAccess(answers({ distance: "40 m" }), 25)).toEqual(["Pallet truck"]);
    expect(kitForAccess(answers({ parking: "no" }), 25)).toEqual(["Pallet truck"]);
    expect(kitForAccess(answers({ distance: "25 m" }), 25)).toEqual([]);
  });

  it("brings stair protection only when steps are above the rule", () => {
    const at = answers({ groundFloor: "no", floorLevel: 1, steps: 6, equipmentLift: "no" });
    const over = answers({ groundFloor: "no", floorLevel: 1, steps: 7, equipmentLift: "yes" });
    expect(kitForAccess(at, 25)).toEqual([]);
    expect(kitForAccess(over, 25)).toEqual(["Stair protection"]);
    expect(ACCESS_KIT_RULES.find((rule) => rule.id === "steps")).toMatchObject({ stepsAbove: 6, item: "Stair protection" });
  });
});
