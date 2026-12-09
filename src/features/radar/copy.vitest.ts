import { describe, expect, it } from "vitest";
import { factorsMatchScore, presentFactor, summaryCopy } from "@/features/radar/copy";

describe("score copy", () => {
  it("shows a keyword once, with the matched word as the detail", () => {
    expect(presentFactor({ key: "legacy", label: "Keyword: gym", points: 0, reason: "Keyword: gym" })).toEqual({
      key: "legacy",
      label: "Keyword",
      detail: "gym",
      points: 0,
    });
  });

  it("hides a reason that repeats the label", () => {
    expect(presentFactor({ key: "lost_site", label: "Lost site", points: 0, reason: "Lost site" }).detail).toBe("");
  });

  it("treats zero-point reasons as a stale score", () => {
    expect(factorsMatchScore([{ points: 0 }, { points: 0 }], 52)).toBe(false);
    expect(factorsMatchScore([{ points: 12 }, { points: 10 }], 22)).toBe(true);
  });

  it("does not repeat the headline as the summary", () => {
    const headline = "Change of use: Reflective Fitness gym to dental practice";
    const description = "Full Planning Permission. Change of use of the existing Reflective Fitness gym to form an accessible dental practice.";
    expect(summaryCopy(headline, description, description)).toBe(description);
    expect(summaryCopy(headline, headline, headline)).toBe("");
  });
});
