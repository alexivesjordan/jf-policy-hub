import { describe, expect, it } from "vitest";
import { parseRejectReason, parseSalesPatch, parseTaskTitle } from "@/features/radar/detail-form";

describe("radar sales form", () => {
  it("accepts outreach, a follow-up and notes", () => {
    const parsed = parseSalesPatch({ outreach: "meeting", followUp: "2026-12-18", notes: " Ask for the layout. ", ownerId: "" });
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    expect(parsed.patch.outreach_status).toBe("meeting");
    expect(parsed.patch.next_follow_up).toBe("2026-12-18");
    expect(parsed.patch.sales_notes).toBe("Ask for the layout.");
    expect(parsed.patch.owner_id).toBeNull();
  });

  it("refuses an unknown outreach status and a long note", () => {
    expect(parseSalesPatch({ outreach: "emailed", followUp: "", notes: "", ownerId: "" }).ok).toBe(false);
    expect(parseSalesPatch({ outreach: "contacted", followUp: "18 Dec", notes: "", ownerId: "" }).ok).toBe(false);
    expect(parseSalesPatch({ outreach: "contacted", followUp: "", notes: "x".repeat(5001), ownerId: "" }).ok).toBe(false);
  });

  it("requires a task name and a reject reason", () => {
    expect(parseTaskTitle("  " ).ok).toBe(false);
    expect(parseTaskTitle("Call the buyer").ok).toBe(true);
    expect(parseRejectReason("no").ok).toBe(false);
    expect(parseRejectReason("Cleaning only").ok).toBe(true);
  });
});
