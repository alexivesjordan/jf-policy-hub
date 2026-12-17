import { describe, expect, it } from "vitest";
import { blackoutWarning, matchingBlackouts, type BlackoutWindow } from "@/lib/hr/blackouts";

const blackouts: BlackoutWindow[] = [
  { id: "company", scope: "company", department: null, startDate: "2026-12-01", endDate: "2026-12-24", label: "Peak install season" },
  { id: "installs", scope: "department", department: "Installs", startDate: "2026-12-08", endDate: "2026-12-09", label: "Install stocktake" },
  { id: "warehouse", scope: "department", department: "Warehouse", startDate: "2026-12-18", endDate: "2026-12-19", label: "Warehouse count" },
];

describe("blackout warnings", () => {
  it("names a company blackout and still allows the request", () => {
    const matches = matchingBlackouts("2026-12-18", "2026-12-19", "Office", blackouts);
    expect(matches.map((item) => item.id)).toEqual(["company"]);
    expect(blackoutWarning(matches, "request")).toBe("Overlaps Peak install season (1 Dec 2026 – 24 Dec 2026). You can still send it.");
  });

  it("adds the person's department blackout and keeps approval available", () => {
    const matches = matchingBlackouts("2026-12-08", "2026-12-09", " installs ", blackouts);
    expect(matches.map((item) => item.label)).toEqual(["Peak install season", "Install stocktake"]);
    expect(blackoutWarning(matches, "review")).toContain("Install stocktake (8 Dec 2026 – 9 Dec 2026)");
    expect(blackoutWarning(matches, "review")).toContain("You can still approve it.");
  });

  it("ignores another department and dates that do not overlap", () => {
    expect(matchingBlackouts("2026-12-18", "2026-12-19", "Installs", blackouts).map((item) => item.id)).toEqual(["company"]);
    expect(matchingBlackouts("2026-12-28", "2026-12-29", "Warehouse", blackouts)).toEqual([]);
    expect(blackoutWarning([], "request")).toBeNull();
    expect(matchingBlackouts("2026-12-19", "2026-12-18", "Warehouse", blackouts)).toEqual([]);
  });
});
