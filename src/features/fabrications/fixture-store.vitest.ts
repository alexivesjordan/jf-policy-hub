import { describe, expect, it } from "vitest";
import { fixtureAssign, fixtureBookings, fixtureJob, fixtureMove } from "./fixture-store";

describe("fabrication job assignment", () => {
  it("rejects a missing job before reading its stage", () => {
    expect(() => fixtureAssign("missing-job", "coat-lewis")).toThrow("That job was not found.");
  });

  it("keeps fabricators off coating and installers off fabrication", () => {
    expect(() => fixtureAssign("job-2", "fab-adrian")).toThrow("Assign Lewis or Christian.");
    expect(() => fixtureAssign("job-3", "coat-lewis")).toThrow("Assign a fabricator.");
  });

  it("cancels the previous coater booking when a coating job is reassigned", () => {
    fixtureAssign("job-2", "coat-lewis");
    fixtureAssign("job-2", "coat-christian");
    const open = fixtureBookings().filter((row) => row.job_id === "job-2" && (row.status === "scheduled" || row.status === "in_progress"));
    expect(open).toHaveLength(1);
    expect(open[0]?.resource_id).toBe("coat-christian");
    expect(fixtureBookings().some((row) => row.job_id === "job-2" && row.resource_id === "coat-lewis" && row.status === "cancelled")).toBe(true);
  });

  it("clears a fabricator when a combined job moves into coating", () => {
    const moved = fixtureMove("job-5", "coating", "", false);
    expect(moved.assignee_resource_id).toBeNull();
    expect(fixtureJob("job-5")?.job.assignee_resource_id).toBeNull();
    expect(fixtureBookings().some((row) => row.job_id === "job-5" && row.status === "in_progress")).toBe(false);
  });
});
