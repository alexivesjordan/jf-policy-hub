import { describe, expect, it } from "vitest";
import { HEADLINE_LIMIT, shortHeadline } from "@/features/radar/headline";

const NEWARK = "Full Planning Permission. Change of use of the existing Reflective Fitness gym to form an accessible dental practice";

describe("planning headlines", () => {
  it("turns a PlanIt description into a short headline", () => {
    const headline = shortHeadline({
      title: NEWARK,
      description: `${NEWARK} at Bowbridge Road, Newark. The proposal removes the fitness use.`,
      source: "planit",
      place: "Newark and Sherwood",
    });
    expect(headline).toBe("Change of use: Reflective Fitness gym to dental practice");
    expect(headline.length).toBeLessThanOrEqual(HEADLINE_LIMIT);
    expect(headline).not.toBe(NEWARK);
  });

  it("leaves a short tender title alone", () => {
    expect(shortHeadline({
      title: "Supply and installation of fitness equipment",
      description: "The council is buying a fitness suite.",
      source: "find-a-tender",
    })).toBe("Supply and installation of fitness equipment");
  });
});
