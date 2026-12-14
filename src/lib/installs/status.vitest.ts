import { describe, expect, it } from "vitest";
import { boardColumn, installStatusLabel, isLiveInstallStatus, isLongInstall, REQUESTED_NOTICE } from "@/lib/installs/status";

describe("install status", () => {
  it("uses one label for the old booked and scheduled values", () => {
    expect(installStatusLabel("booked")).toBe("Booked (Access form sent)");
    expect(installStatusLabel("scheduled")).toBe("Booked (Access form sent)");
    expect(installStatusLabel("form_done")).toBe("Booked (Access form completed)");
    expect(installStatusLabel("awaiting_feedback")).toBe("Completed (Awaiting feedback)");
    expect(boardColumn("ready")).toBe("form_done");
    expect(boardColumn("awaiting_access")).toBe("form_sent");
  });

  it("treats four days as a request and keeps a confirmed install live", () => {
    expect(isLongInstall(3)).toBe(false);
    expect(isLongInstall(4)).toBe(true);
    expect(isLiveInstallStatus("requested")).toBe(false);
    expect(isLiveInstallStatus("form_sent")).toBe(true);
    expect(isLiveInstallStatus("cancelled")).toBe(false);
    expect(REQUESTED_NOTICE).toMatch(/requested, not confirmed/);
  });
});
