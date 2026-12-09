import { describe, expect, it } from "vitest";
import { DEFAULT_RADAR_SETTINGS } from "@/features/radar/defaults";
import { recomputeFields } from "@/features/radar/recompute";

const NEWARK = "Full Planning Permission. Change of use of the existing Reflective Fitness gym to form an accessible dental practice at Bowbridge Road, Newark.";

describe("recompute stored opportunities", () => {
  it("shortens the PlanIt headline, drops the council place, and marks a lost site", () => {
    const next = recomputeFields({
      id: "22222222-2222-4222-8222-222222222205",
      source: "planit",
      title: NEWARK,
      description: NEWARK,
      headline: NEWARK,
      buyer: "Newark and Sherwood",
      lpa: "Newark and Sherwood",
      place: "Newark and Sherwood",
      site_address: "Reflective Fitness, Bowbridge Road, Newark",
      project_status: "planning_granted",
      value_amount: null,
      expected_date: null,
      deadline: null,
      contact_name: null,
      contact_email: null,
      contact_phone: null,
      cpv_codes: [],
      decision_status: "Permitted",
    }, DEFAULT_RADAR_SETTINGS);
    expect(next.headline).toBe("Change of use: Reflective Fitness gym to dental practice");
    expect(next.headline).not.toBe(NEWARK);
    expect(next.place).toBe("Reflective Fitness, Bowbridge Road, Newark");
    expect(next.score).toBe(0);
    expect(next.score_version).toBe("rules-v3");
    expect(next.score_factors).toEqual([expect.objectContaining({ key: "lost_site", points: 0 })]);
  });
});
