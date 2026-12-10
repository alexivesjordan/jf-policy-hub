import { readFileSync } from "node:fs";
import { describe, expect, it, vi } from "vitest";
import { classifyServiceSaveError, serviceVisitRefreshPaths } from "./save-result";

describe("service save errors", () => {
  it("keeps an overlap warning as a choice the form can confirm", () => {
    const result = classifyServiceSaveError(
      {
        message: "app: These times overlap with FIXTURE — Christian at Training Station (11:00–12:30), Lewis Beale at Training Station (11:00–12:30).",
      },
      "That visit could not be saved.",
    );
    expect(result).toEqual({
      ok: false,
      overlap: true,
      message: "These times overlap with FIXTURE — Christian at Training Station (11:00–12:30), Lewis Beale at Training Station (11:00–12:30).",
    });
  });

  it("reads the overlap text when it is only in the details", () => {
    const result = classifyServiceSaveError(
      { message: "P0001", details: "app: These times overlap with Ada at Early Gym (11:00–12:30)." },
      "That visit could not be saved.",
    );
    expect(result.overlap).toBe(true);
    expect(result.message).toBe("These times overlap with Ada at Early Gym (11:00–12:30).");
  });

  it("shows another app error instead of the fallback", () => {
    expect(classifyServiceSaveError({ message: "app: Enter a start time." }, "That visit could not be saved.")).toEqual({
      ok: false,
      message: "Enter a start time.",
    });
  });

  it("uses the fallback when the database error has no app message", () => {
    const logged = vi.spyOn(console, "error").mockImplementation(() => {});
    expect(classifyServiceSaveError({ message: "permission denied for function service_visit_save" }, "That visit could not be saved.")).toEqual({
      ok: false,
      message: "That visit could not be saved.",
    });
    expect(logged).toHaveBeenCalledWith("permission denied for function service_visit_save");
    expect(classifyServiceSaveError(null, "That visit could not be saved.").message).toBe("That visit could not be saved.");
    logged.mockRestore();
  });
});

describe("service visit refresh", () => {
  it("refreshes the board and the operations schedule even before an id is known", () => {
    expect(serviceVisitRefreshPaths()).toEqual(["/service", "/service/day", "/operations/schedule"]);
  });

  it("refreshes the visit, the job, and the engineer's day once the visit exists", () => {
    expect(serviceVisitRefreshPaths("visit-1")).toEqual([
      "/service",
      "/service/day",
      "/operations/schedule",
      "/service/visits/visit-1",
      "/service/day/visit-1",
      "/service/job/visit-1",
    ]);
  });

  it("is what the service actions call after a save", () => {
    const source = readFileSync(new URL("../../features/service/actions.ts", import.meta.url), "utf8");
    expect(source).toContain("classifyServiceSaveError");
    expect(source).toContain("serviceVisitRefreshPaths");
    expect(source).not.toContain('revalidatePath("/operations/schedule")');
  });
});
