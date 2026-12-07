import { describe, expect, it } from "vitest";
import { fromPlanitRecord, planitChangedFrom, planitDropReason, planitSearchUrl, PLANIT_SEARCHES } from "@/features/radar/planit";

describe("planit discovery", () => {
  it("asks for records that changed, not a two-day decided window", () => {
    const url = new URL(planitSearchUrl("2026-10-01", 1));
    expect(url.searchParams.get("different_start")).toBe("2026-10-01");
    expect(url.searchParams.get("app_state")).toBeNull();
    expect(url.searchParams.get("decided_start")).toBeNull();
    expect(url.searchParams.get("search")).toMatch(/padel/);
    for (const search of PLANIT_SEARCHES) expect(search.length).toBeLessThan(500);
  });

  it("walks back one day from the last successful run, and uses the full backfill window", () => {
    expect(planitChangedFrom(new Date("2026-12-06T06:00:00Z"), new Date("2026-12-07T06:00:00Z"), 2)).toBe("2026-12-05");
    expect(planitChangedFrom(new Date("2026-12-06T06:00:00Z"), new Date("2026-12-07T00:00:00Z"), 180)).toBe("2026-06-10");
  });

  it("drops householder and gym-to-dental noise and keeps a submitted gym", () => {
    expect(planitDropReason({ app_type: "Householder", description: "Home gym" })).toBe("householder");
    expect(planitDropReason({ description: "Change of use of the existing gym to a dental practice", app_state: "Permitted" })).toBe("change of use from a gym");
    expect(fromPlanitRecord({
      name: "dental-1",
      description: "Change of use of the existing Reflective Fitness gym to a dental practice",
      app_state: "Permitted",
      url: "https://www.planit.org.uk/planapplic/dental-1/",
    })).toBeNull();
    const submitted = fromPlanitRecord({
      name: "gym-1",
      description: "Change of use to a gym",
      app_state: "Undecided",
      app_type: "Full",
      url: "https://www.planit.org.uk/planapplic/gym-1/",
    });
    expect(submitted?.projectStatus).toBe("planning_submitted");
    expect(fromPlanitRecord({
      name: "padel-1",
      description: "Covered padel tennis facility",
      app_state: "Permitted",
      url: "https://www.planit.org.uk/planapplic/padel-1/",
    })?.projectStatus).toBe("planning_granted");
  });
});
