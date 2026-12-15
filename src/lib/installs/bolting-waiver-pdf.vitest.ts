import { describe, expect, it } from "vitest";
import { buildBoltingWaiverPdf, waiverSignedStamp } from "@/lib/installs/bolting-waiver-pdf";
import { pdfBytesToLayoutText } from "@/lib/quotes/pdf-text";

describe("signed waiver pdf", () => {
  it("prints the signed text, name, time, IP, order and version", async () => {
    const bytes = await buildBoltingWaiverPdf({
      body: "[PLACEHOLDER] Bolting-down waiver.\n\nCustomer: Harbour Gym",
      signerName: "Alex Jordan",
      signedAt: "2026-12-15T14:05:09.000Z",
      ip: "203.0.113.8",
      orderNumber: "SO-00490",
      version: 1,
    });
    expect(Buffer.from(bytes.subarray(0, 5)).toString("latin1")).toBe("%PDF-");
    const text = await pdfBytesToLayoutText(bytes);
    expect(text).toContain("[PLACEHOLDER] Bolting-down waiver.");
    expect(text).toContain("Customer: Harbour Gym");
    expect(text).toContain("Alex Jordan");
    expect(text).toContain("203.0.113.8");
    expect(text).toContain("SO-00490");
    expect(text).toContain("Version 1");
    expect(text).toContain(waiverSignedStamp("2026-12-15T14:05:09.000Z"));
  });
});
