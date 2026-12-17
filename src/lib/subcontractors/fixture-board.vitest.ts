import { describe, expect, it } from "vitest";
import { fixtureSubcontractorRpc } from "@/lib/subcontractors/fixture-board";

const draig = "10000000-0000-4000-8000-000000000003";

describe("fixture insurance gate", () => {
  it("emails a subcontractor when no insurance is on file", () => {
    const send = { subcontractorId: draig, replyToken: "a".repeat(24), subject: "Install quote", to: "chris@draigfitness.com" };
    const opened = fixtureSubcontractorRpc("subcontractor_open", { p_dates: ["2026-11-16"], p_sends: [send] });
    expect(opened.handled).toBe(true);
    const data = opened.data as { installId: string; threads: { id: string }[] };
    expect(data.installId).toMatch(/^[0-9a-f-]{36}$/);
    expect(data.threads).toHaveLength(1);
    expect(() => fixtureSubcontractorRpc("subcontractor_open", { p_dates: ["2026-11-16"], p_sends: [send] })).toThrow(/already emailed/);
    const again = fixtureSubcontractorRpc("subcontractor_followup", { p_install: data.installId });
    expect(again.data).toMatchObject({ orderNumber: "FIXTURE-Q-1001", postcode: "LS1 4DY" });
  });
});
