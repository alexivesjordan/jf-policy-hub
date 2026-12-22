import { describe, expect, it } from "vitest";
import { sendPulseEmail, type EmailIo } from "@/lib/email/send";
import { emptyLabour } from "./types";
import {
  customerPayloadHasInternalFigures,
  customerQuoteView,
  isValidCustomerEmail,
  quoteEmailBodies,
  readyToCollectBodies,
} from "./email";

describe("customer email payloads", () => {
  it("requires a valid customer email before send", () => {
    expect(isValidCustomerEmail("")).toBe(false);
    expect(isValidCustomerEmail("not-an-email")).toBe(false);
    expect(isValidCustomerEmail("buyer@example.com")).toBe(true);
  });

  it("keeps internal cost, markup, profit, and extras off the customer preview", () => {
    const labour = emptyLabour();
    labour.workshop.normal = 2;
    const view = customerQuoteView({
      quoteNumber: "JFQ-0001",
      customerName: "Example Gym",
      description: "Rack",
      category: "fabrication",
      labour,
      materials: [{ id: "1", description: "Steel", qty: 1, unitCost: 40 }],
    });
    const bodies = quoteEmailBodies(view);
    expect(view.business).toBe("Jordan Metalwork");
    expect(customerPayloadHasInternalFigures(view)).toBe(false);
    expect(bodies.text).not.toMatch(/profit|markup|labour cost|extras not allowed/i);
    expect(bodies.html).not.toMatch(/profit|markup|labour cost|extras not allowed/i);
    expect(bodies.text).toContain("Total inc VAT");
    expect(readyToCollectBodies({ quoteNumber: "JFQ-0001", customerName: "Example Gym", description: "Rack" }).subject)
      .toContain("ready to collect");
  });

  it("never sends a customer quote to an external inbox outside production", async () => {
    let calls = 0;
    const io: EmailIo = {
      env: { RESEND_API_KEY: "re_test_not_real", VERCEL_ENV: "preview" },
      fetch: async () => {
        calls += 1;
        return new Response(JSON.stringify({ id: "nope" }), { status: 200 });
      },
      record: async () => undefined,
    };
    const result = await sendPulseEmail({
      to: "buyer@example.com",
      subject: "Jordan Metalwork quote JFQ-0001",
      template: "fab_quote",
      text: "Quote",
      html: "<p>Quote</p>",
    }, io);
    expect(result.status).toBe("logged");
    expect(calls).toBe(0);
  });
});
