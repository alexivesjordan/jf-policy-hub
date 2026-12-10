import { describe, expect, it } from "vitest";
import { fromPlanitRecord, fetchPlanitNotices, planitChangedFrom, planitDropReason, planitResumeFrom, planitRetryDelayMs, planitSearchUrl, planitSlices, PLANIT_GAP_MS, PLANIT_SEARCHES, PLANIT_SLICE_DAYS, PLANIT_TIMEOUT_MS } from "@/features/radar/planit";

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
    expect(planitDropReason({
      description: "Full Planning Permission. Change of use of the existing Reflective Fitness gym to form an accessible dental practice",
      app_type: "Full",
    })).toBe("change of use from a gym");
    expect(planitDropReason({
      description: "Full Planning Permission. Conversion of agricultural barn to a dwelling including a gym. Sedgemoor.",
      app_type: "Full",
    })).toBe("private gym in a dwelling");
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

  it("cuts the backfill into week-long slices and resumes after the last finished one", () => {
    expect(PLANIT_SLICE_DAYS).toBeLessThanOrEqual(7);
    expect(PLANIT_GAP_MS).toBeGreaterThanOrEqual(2_000);
    expect(PLANIT_TIMEOUT_MS).toBeGreaterThan(20_000);
    expect(planitSlices("2026-06-10", "2026-06-24")).toEqual([
      { from: "2026-06-10", to: "2026-06-17" },
      { from: "2026-06-17", to: "2026-06-24" },
    ]);
    expect(planitSlices("2026-12-07", "2026-12-07")).toEqual([]);
    const now = new Date("2026-12-07T00:00:00Z");
    expect(planitResumeFrom(null, now, 180)).toBe("2026-06-10");
    expect(planitResumeFrom("2026-07-01", now, 180)).toBe("2026-07-01");
    expect(planitResumeFrom("2026-01-01", now, 180)).toBe("2026-06-10");
  });

  it("waits for Retry-After on 429 and keeps at least two seconds between calls", async () => {
    expect(planitRetryDelayMs(200, "9", 0, 0)).toBeNull();
    expect(planitRetryDelayMs(429, "5", 0, 0)).toBe(5_000);
    expect(planitRetryDelayMs(429, "1", 0, 0)).toBe(PLANIT_GAP_MS);
    expect(planitRetryDelayMs(429, null, 2, 0)).toBe(8_000);
    expect(planitRetryDelayMs(429, "15622", 0, 0)).toBe(15_622_000);
    const pauses: number[] = [];
    let calls = 0;
    const fetchImpl = (async () => {
      calls += 1;
      if (calls === 1) return new Response("", { status: 429, headers: { "retry-after": "5" } });
      return new Response(JSON.stringify({ records: [], total: 0 }), {
        status: 200,
        headers: { "content-type": "application/json" },
      });
    }) as typeof fetch;
    await fetchPlanitNotices("2026-12-01", fetchImpl, 1, "2026-12-02", {
      pause: async (ms) => { pauses.push(ms); },
      now: () => 1_000_000,
    });
    expect(pauses.some((ms) => ms >= 5_000)).toBe(true);
    expect(pauses.some((ms) => ms >= PLANIT_GAP_MS)).toBe(true);
  });
});
