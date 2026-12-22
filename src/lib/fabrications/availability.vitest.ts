import { describe, expect, it } from "vitest";
import {
  assignmentBlockedByAbsence,
  clashWarnings,
  filterInstallOrServiceResources,
  higherPriorityOverlap,
} from "./availability";

describe("shared availability", () => {
  it("treats People Pulse absence as a fabrication conflict", () => {
    const conflicts = [{ kind: "leave" as const, label: "annual" }];
    expect(assignmentBlockedByAbsence(conflicts)).toBe(true);
    expect(clashWarnings(conflicts)[0]).toContain("away");
  });

  it("names a powder coating booking that occupies Lewis or Christian", () => {
    const warnings = clashWarnings([{ kind: "powder_coating", label: "JFQ-0008", priority: "high", promisedOn: "2026-12-24" }]);
    expect(warnings[0]).toBe("Powder coating: JFQ-0008");
  });

  it("never offers fabricators for installs or service", () => {
    const pool = [
      { id: "1", name: "Adrian", resourceType: "fabricator" },
      { id: "2", name: "Steve", resourceType: "fabricator" },
      { id: "3", name: "Lewis Beale", resourceType: "installer" },
      { id: "4", name: "Christian Brown", resourceType: "installer" },
    ];
    expect(filterInstallOrServiceResources(pool).map((row) => row.name)).toEqual(["Lewis Beale", "Christian Brown"]);
  });

  it("flags a higher-priority job overlapping a lower-priority promised job", () => {
    const hits = higherPriorityOverlap(
      { priority: "urgent", promisedOn: "2026-12-23" },
      [{ kind: "powder_coating", label: "JFQ-0003", priority: "low", promisedOn: "2026-12-23" }],
    );
    expect(hits).toHaveLength(1);
  });
});
