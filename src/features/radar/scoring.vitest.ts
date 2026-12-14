import { describe, expect, it } from "vitest";
import { DEFAULT_RADAR_SETTINGS } from "@/features/radar/defaults";
import { keywordHits, matchingBand, matchingCpv, scoreOpportunity } from "@/features/radar/scoring";

const config = DEFAULT_RADAR_SETTINGS;

describe("radar scoring", () => {
  it("matches a phrase and a whole word, and skips a longer medical word", () => {
    expect(keywordHits("Supply to the leisure centre", config.keywords)).toContain("leisure centre");
    expect(keywordHits("New gym equipment", ["gym"])).toEqual(["gym"]);
    expect(keywordHits("Cardiology clinic", ["cardio"])).toEqual([]);
    expect(keywordHits("Gymnasium refurbishment", ["gym"])).toEqual([]);
  });

  it("matches a CPV prefix either way", () => {
    expect(matchingCpv(["37421000"], ["3742"])).toBe("3742");
    expect(matchingCpv(["3742"], ["37420000"])).toBe("37420000");
    expect(matchingCpv(["90910000"], ["3742"])).toBeNull();
    expect(matchingCpv(["45212210"], ["45212000"])).toBe("45212000");
    expect(matchingCpv(["45212290"], ["45212000"])).toBe("45212000");
  });

  it("lets 45453100 count only alongside a keyword", () => {
    const gated = { ...config, cpvCodes: ["45453100"] };
    const alone = scoreOpportunity({
      title: "Refurbishment of a civic hall",
      description: "General building work",
      buyer: "Council",
      cpvCodes: ["45453100"],
      valueAmount: 80000,
    }, gated);
    expect(alone.relevant).toBe(false);
    const withKeyword = scoreOpportunity({
      title: "Leisure centre refurbishment",
      description: "Gym hall and changing rooms",
      buyer: "Council",
      cpvCodes: ["45453100"],
      valueAmount: 80000,
    }, gated);
    expect(withKeyword.relevant).toBe(true);
    expect(withKeyword.reasons).toContain("CPV 45453100");
  });

  it("puts a boundary amount in the higher band only", () => {
    expect(matchingBand(25000, config.valueBands)?.label).toBe("Core supply");
    expect(matchingBand(4999, config.valueBands)).toBeNull();
  });

  it("scores a fitness equipment notice and lists the reasons", () => {
    const result = scoreOpportunity(
      {
        title: "Supply and installation of fitness equipment for a leisure centre",
        description: "Cardio machines and strength equipment",
        buyer: "Test Borough Council",
        cpvCodes: ["37420000"],
        valueAmount: 65000,
      },
      config,
    );
    expect(result.relevant).toBe(true);
    expect(result.score).toBeGreaterThan(0);
    expect(result.score).toBeLessThanOrEqual(100);
    expect(result.reasons.some((reason) => reason.startsWith("Keyword:"))).toBe(true);
    expect(result.reasons).toContain("CPV 37400000");
    expect(result.reasons).toContain("Value in Core supply");
  });

  it("does not keep a value-only or unrelated notice", () => {
    expect(scoreOpportunity({
      title: "Taxi and MPV framework",
      description: "Passenger transport",
      buyer: "County Council",
      cpvCodes: ["60000000"],
      valueAmount: 50000,
    }, config).relevant).toBe(false);
    expect(scoreOpportunity({
      title: "Cleaning contract",
      description: "Cleaning services",
      buyer: "School",
      cpvCodes: [],
      valueAmount: 80000,
    }, config)).toMatchObject({ relevant: false, score: 0, reasons: ["Excluded: cleaning"] });
  });

  it("keeps sports-hall flooring because Jordan sells gym flooring", () => {
    const result = scoreOpportunity({
      title: "Radmoor Sports Hall Flooring Replacement",
      description: "Replacement of sprung sports hall flooring",
      buyer: "Loughborough College",
      cpvCodes: ["45432100"],
      valueAmount: 500000,
      source: "contracts-finder",
      projectStatus: "tendering",
    }, config);
    expect(result.relevant).toBe(true);
    expect(result.reasons.some((reason) => reason.startsWith("Excluded:"))).toBe(false);
  });

  it("drops a gym that is becoming a dental practice and a home gym", () => {
    const newark = "Full Planning Permission. Change of use of the existing Reflective Fitness gym to form an accessible dental practice";
    const dental = scoreOpportunity({
      title: newark,
      description: newark,
      buyer: "Newark and Sherwood",
      cpvCodes: [],
      valueAmount: null,
      source: "planit",
      projectStatus: "planning_granted",
    }, config);
    expect(dental).toMatchObject({ relevant: false, score: 0 });
    expect(dental.factors).toEqual([expect.objectContaining({ key: "lost_site", label: "Lost site", points: 0 })]);
    expect(dental.factors.reduce((sum, factor) => sum + factor.points, 0)).toBe(dental.score);
    expect(scoreOpportunity({
      title: "Home gym in a garage",
      description: "Outbuilding gym ancillary to the dwelling",
      buyer: "Householder",
      cpvCodes: [],
      valueAmount: null,
    }, config).relevant).toBe(false);
  });

  it("flags demolition or closure of a gym as a lost site", () => {
    for (const description of [
      "Demolition of the existing gym and erection of flats",
      "Closure of the fitness centre",
    ]) {
      const result = scoreOpportunity({
        title: description,
        description,
        buyer: "Council",
        cpvCodes: [],
        valueAmount: null,
        source: "planit",
      }, config);
      expect(result.score).toBe(0);
      expect(result.relevant).toBe(false);
      expect(result.factors[0]?.key).toBe("lost_site");
    }
  });

  it("scores a barn dwelling with a private gym at zero", () => {
    const sedgemoor = "Full Planning Permission. Conversion of agricultural barn to a dwelling including a gym. Sedgemoor.";
    const result = scoreOpportunity({
      title: sedgemoor,
      description: sedgemoor,
      buyer: "Sedgemoor",
      cpvCodes: [],
      valueAmount: null,
      source: "planit",
    }, config);
    expect(result.relevant).toBe(false);
    expect(result.score).toBe(0);
    expect(result.reasons.join(" ")).toMatch(/private gym|dwelling/i);
    expect(result.factors.reduce((sum, factor) => sum + factor.points, 0)).toBe(0);
  });

  it("still scores a change of use into a gym", () => {
    const result = scoreOpportunity({
      title: "Change of use to a gym",
      description: "Change of use of a shop to a gym",
      buyer: "Applicant",
      cpvCodes: [],
      valueAmount: null,
      source: "planit",
    }, config);
    expect(result.relevant).toBe(true);
    expect(result.score).toBeGreaterThan(0);
    expect(result.factors.reduce((sum, factor) => sum + factor.points, 0)).toBe(result.score);
  });

  it("scores a granted HYROX gym opening within 90 days at 75 or more", () => {
    const result = scoreOpportunity({
      title: "Elevate Gym HYROX arena and padel courts",
      description: "14,388 sq ft fitness club. Opens January 2027.",
      buyer: "Elevate Gym Group Ltd",
      cpvCodes: [],
      valueAmount: null,
      projectStatus: "planning_granted",
      expectedDate: "2027-01-15",
      source: "planit",
      now: new Date("2026-12-07T00:00:00Z"),
    }, config);
    expect(result.relevant).toBe(true);
    expect(result.score).toBeGreaterThanOrEqual(75);
    expect(result.factors.map((factor) => factor.key)).toEqual([
      "project_status",
      "urgency",
      "size",
      "customer_fit",
      "source_confidence",
      "decision_maker",
    ]);
  });

  it("keeps a non-material amendment under 40", () => {
    const result = scoreOpportunity({
      title: "Non-material amendment to a gym",
      description: "NMA for a fitness suite",
      buyer: "Council",
      cpvCodes: [],
      valueAmount: null,
      source: "planit",
    }, config);
    expect(result.relevant).toBe(true);
    expect(result.score).toBeLessThan(40);
  });

  it("keeps an equipment notice that also mentions flooring", () => {
    const result = scoreOpportunity({
      title: "Supply of gym equipment and replacement flooring",
      description: "Fitness equipment for a leisure centre",
      buyer: "Council",
      cpvCodes: ["37420000"],
      valueAmount: 40000,
    }, config);
    expect(result.relevant).toBe(true);
    expect(result.reasons.some((reason) => reason.startsWith("Excluded:"))).toBe(false);
  });

  it("caps the score at 100", () => {
    const noisy = scoreOpportunity({
      title: config.keywords.join(" "),
      description: "gym equipment",
      buyer: "Gym",
      cpvCodes: ["37440000"],
      valueAmount: 40000,
    }, config);
    expect(noisy.score).toBeLessThanOrEqual(100);
  });
});
