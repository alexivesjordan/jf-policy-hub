import { describe, expect, it } from "vitest";
import { filterInstallList, installListView, sortInstallList, type InstallListRow } from "@/lib/installs/ops-list";

const today = "2026-12-14";

function row(patch: Partial<InstallListRow>): InstallListRow {
  return {
    id: patch.id ?? "1",
    customerName: patch.customerName ?? "Harbour Gym",
    orderNumber: patch.orderNumber ?? "SO-1",
    startOn: patch.startOn ?? "2026-12-16",
    endOn: patch.endOn ?? "2026-12-18",
    lengthDays: patch.lengthDays ?? 3,
    status: patch.status ?? "form_sent",
    installers: patch.installers ?? ["Lewis Beale"],
    vehicles: patch.vehicles ?? ["AB12 CDE"],
    repName: patch.repName ?? "Riley Hart",
  };
}

describe("install list", () => {
  it("splits requested, upcoming, current, and previous", () => {
    expect(installListView(row({ status: "requested", startOn: "2026-12-14" }), today)).toBe("requested");
    expect(installListView(row({ status: "form_sent", startOn: "2026-12-16", endOn: "2026-12-18" }), today)).toBe("upcoming");
    expect(installListView(row({ status: "qc", startOn: "2026-12-14", endOn: "2026-12-16" }), today)).toBe("current");
    expect(installListView(row({ status: "in_progress", startOn: "2026-12-01", endOn: "2026-12-02" }), today)).toBe("current");
    expect(installListView(row({ status: "completed", startOn: "2026-12-01", endOn: "2026-12-02" }), today)).toBe("previous");
    expect(installListView(row({ status: "awaiting_feedback" }), today)).toBe("previous");
    expect(installListView(row({ status: "cancelled", startOn: "2026-12-20", endOn: "2026-12-22" }), today)).toBe("previous");
    expect(installListView(row({ status: "form_done", startOn: "2026-12-01", endOn: "2026-12-02" }), today)).toBe("previous");
  });

  it("filters the view and sorts by customer", () => {
    const rows = [
      row({ id: "a", customerName: "Zebra Gym", status: "requested", repName: "Alex" }),
      row({ id: "b", customerName: "Alpha Gym", status: "requested", repName: "Sam", installers: ["Christian Brown"] }),
    ];
    expect(filterInstallList(rows, "requested", today, "christian").map((item) => item.id)).toEqual(["b"]);
    expect(sortInstallList(rows, "customer", "asc").map((item) => item.id)).toEqual(["b", "a"]);
  });
});
