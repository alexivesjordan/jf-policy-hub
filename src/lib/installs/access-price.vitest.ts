import { describe, expect, it } from "vitest";
import { completeAccessAnswers, type AccessAnswers } from "@/lib/installs/access-answers";
import { ACCESS_PRICE_PLACEHOLDERS, accessPriceAdjustments, applyAccessCost } from "@/lib/installs/access-price";

const rates = { ...ACCESS_PRICE_PLACEHOLDERS };

function answers(patch: Record<string, unknown>): AccessAnswers {
  const parsed = completeAccessAnswers({
    groundFloor: "yes",
    parking: "no",
    accessPoint: "double_door",
    otherMode: "none",
    ...patch,
  });
  if (!parsed) throw new Error("fixture answers were incomplete");
  return parsed;
}

describe("access price adjustments", () => {
  it("adds nothing for a ground-floor install with a short on-site carry", () => {
    const result = accessPriceAdjustments(answers({
      parking: "yes",
      distance: "10 m",
      paid: "no",
    }), rates);
    expect(result).toEqual({ lines: [], total: 0 });
  });

  it("charges per floor above ground and per step, using the placeholder rates", () => {
    const result = accessPriceAdjustments(answers({
      groundFloor: "no",
      floorLevel: 2,
      steps: 12,
      parking: "yes",
      distance: "10",
      paid: "no",
    }), rates);
    expect(result.lines.map((line) => [line.id, line.amount])).toEqual([
      ["floors", 80],
      ["steps", 96],
    ]);
    expect(result.total).toBe(176);
    expect(result.lines[0]?.label).toContain("2 × £40");
    expect(result.lines[1]?.label).toContain("12 × £8");
  });

  it("adds one long-carry line when there is no on-site parking", () => {
    const result = accessPriceAdjustments(answers({ parking: "no" }), rates);
    expect(result.lines).toEqual([
      { id: "long_carry", label: "Long carry · no on-site parking", amount: 75 },
    ]);
  });

  it("adds the long-carry line only once the distance is over the threshold", () => {
    const under = accessPriceAdjustments(answers({ parking: "yes", distance: "25 m", paid: "yes" }), rates);
    const over = accessPriceAdjustments(answers({ parking: "yes", distance: "40 metres", paid: "yes" }), rates);
    expect(under.total).toBe(0);
    expect(over.lines[0]).toMatchObject({ id: "long_carry", amount: 75 });
    expect(over.lines[0]?.label).toContain("40 m over 25 m");
  });

  it("adds the uplift to internal cost and then applies markup", () => {
    const adjustments = accessPriceAdjustments(answers({
      groundFloor: "no",
      floorLevel: 1,
      steps: 2,
      parking: "no",
    }), rates);
    const next = applyAccessCost({
      cost: 100,
      customerPrice: 150,
      markup: 0.5,
      minJobCharge: null,
      breakdown: { siteCost: 80, accessLines: [] as { label: string; amount: number }[] },
    }, adjustments);
    expect(adjustments.total).toBe(40 + 16 + 75);
    expect(next.cost).toBe(231);
    expect(next.customerPrice).toBe(346.5);
    expect(next.breakdown?.siteCost).toBe(211);
    expect(next.breakdown?.accessLines).toHaveLength(3);
  });

  it("keeps a minimum charge that is still above the marked-up cost, and leaves a blocked price alone", () => {
    const adjustments = accessPriceAdjustments(answers({ parking: "no" }), rates);
    const held = applyAccessCost({
      cost: 100,
      customerPrice: 400,
      markup: 0.5,
      minJobCharge: 400,
      breakdown: { siteCost: 100 },
    }, adjustments);
    expect(held.cost).toBe(175);
    expect(held.customerPrice).toBe(400);
    const blocked = applyAccessCost({
      cost: null,
      customerPrice: null,
      markup: null,
      minJobCharge: null,
      blockedReason: "Enter the postcode.",
      breakdown: null,
    }, adjustments);
    expect(blocked.customerPrice).toBeNull();
  });
});
