import { describe, expect, it } from "vitest";
import { barBox, daysInMonth, filterPeople, layoutLanes, sampleTeamGrid, spanLetter } from "@/lib/hr/team-grid";

const days = daysInMonth("2026-12-17");

describe("team calendar geometry", () => {
  it("spans a full holiday and a half day on the last afternoon", () => {
    const grid = sampleTeamGrid();
    const holiday = barBox(grid.spans[0]!, days);
    expect(days).toHaveLength(31);
    expect(holiday?.left).toBeCloseTo((6 / 31) * 100);
    expect(holiday?.width).toBeCloseTo((5 / 31) * 100);
    const request = barBox(grid.spans[1]!, days);
    expect(request?.width).toBeCloseTo((2.5 / 31) * 100);
    expect(spanLetter("leave_request")).toBe("R");
    expect(spanLetter("sickness_closed")).toBe("S");
  });

  it("filters approvees, team, and location without dropping the row identity", () => {
    const people = filterPeople(sampleTeamGrid().people, { q: "avery", department: "", team: "Fabricator", location: "warehouse", approvees: true });
    expect(people.map((person) => person.name)).toEqual(["Avery Quinn"]);
    expect(filterPeople(sampleTeamGrid().people, { q: "", department: "Installs", team: "", location: "", approvees: true }).map((person) => person.id)).toEqual(["emp-blake"]);
  });

  it("stacks overlapping bars on separate lanes", () => {
    const lanes = layoutLanes([
      { id: "a", startsOn: "2026-12-01", endsOn: "2026-12-04" },
      { id: "b", startsOn: "2026-12-04", endsOn: "2026-12-06" },
      { id: "c", startsOn: "2026-12-08", endsOn: "2026-12-08" },
    ]);
    expect(lanes.find((item) => item.id === "a")?.lane).toBe(0);
    expect(lanes.find((item) => item.id === "b")?.lane).toBe(1);
    expect(lanes.find((item) => item.id === "c")?.lane).toBe(0);
  });
});
