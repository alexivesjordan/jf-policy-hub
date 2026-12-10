import { describe, expect, it } from "vitest";
import { money, moneyRange, optionLabel, OUTREACH_OPTIONS, scoreBand, shortDate } from "@/features/radar/labels";

describe("radar labels", () => {
  it("names the outreach ladder", () => {
    expect(optionLabel(OUTREACH_OPTIONS, "not_contacted")).toBe("Not contacted");
    expect(optionLabel(OUTREACH_OPTIONS, "quoted")).toBe("Quoted");
    expect(optionLabel(OUTREACH_OPTIONS, "")).toBe("");
  });

  it("formats dates and money without a time", () => {
    expect(shortDate("2026-12-18T12:00:00.000Z")).toBe("18 Dec 2026");
    expect(shortDate("not-a-date")).toBe("");
    expect(money(65000)).toBe("£65,000");
    expect(moneyRange(40000, 65000)).toBe("£40,000–£65,000");
    expect(moneyRange(65000, 65000)).toBe("£65,000");
    expect(moneyRange(null, null)).toBe("");
  });

  it("bands a score the same way as the list", () => {
    expect(scoreBand(92)).toBe("hot");
    expect(scoreBand(70)).toBe("warm");
    expect(scoreBand(22)).toBe("cold");
  });
});
