import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { renderWaiverBody, waiverBodyHash, waiverLetter, waiverStatusText, WAIVER_PLACEHOLDER } from "@/lib/installs/bolting-waiver";
import { sendPulseEmail } from "@/lib/email/send";

describe("bolting waiver", () => {
  it("fills the merge fields and keeps the placeholder line", () => {
    const body = renderWaiverBody(WAIVER_PLACEHOLDER, {
      customerName: "Harbour Gym",
      siteAddress: "1 Quay Street",
      orderNumber: "SO-00490",
      date: "15/12/2026",
    });
    expect(body).toContain("[PLACEHOLDER] Bolting-down waiver.");
    expect(body).toContain("Customer: Harbour Gym");
    expect(body).toContain("Site: 1 Quay Street");
    expect(body).toContain("Order: SO-00490");
    expect(body).toContain("Date: 15/12/2026");
    expect(body).not.toContain("{{");
    expect(waiverBodyHash(body)).toMatch(/^[0-9a-f]{64}$/);
  });

  it("labels each waiver state", () => {
    expect(waiverStatusText({ status: "not_required", kitBolted: false })).toBe("Not required");
    expect(waiverStatusText({ status: "sent", kitBolted: true })).toBe("Sent");
    expect(waiverStatusText({ status: "not_sent", kitBolted: true, contactEmail: "" })).toBe("Not sent (no email)");
    expect(waiverStatusText({ status: "not_sent", kitBolted: true, contactEmail: "a@b.co" })).toBe("Not sent");
    expect(waiverStatusText({
      status: "signed",
      kitBolted: true,
      signedAt: "2026-12-15T10:00:00.000Z",
      signerName: "Alex Jordan",
    })).toBe("Signed · 15/12/2026 · Alex Jordan");
  });

  it("puts the sign link in the letter and not the customer address as a second recipient", () => {
    const letter = waiverLetter({
      customerName: "Harbour Gym",
      siteAddress: "1 Quay Street",
      orderNumber: "SO-00490",
      url: "https://pulse.jordanfitness.com/waiver/token",
    });
    expect(letter.subject).toContain("SO-00490");
    expect(letter.html).toContain("https://pulse.jordanfitness.com/waiver/token");
    expect(letter.text).toContain("Sign the waiver: https://pulse.jordanfitness.com/waiver/token");
    expect(letter.html).not.toContain("customer@");
  });

  it("sends the waiver through Pulse email, which refuses a customer address outside production", async () => {
    const source = readFileSync(new URL("./issue-bolting-waiver.ts", import.meta.url), "utf8");
    expect(source).toContain("deliverPulseEmail");
    expect(source).not.toContain("api.resend.com");
    let delivered = "";
    const result = await sendPulseEmail({
      to: "customer@example.com",
      subject: "Bolting-down waiver",
      template: "bolting_waiver",
      text: "Sign",
      html: "<p>Sign</p>",
    }, {
      env: {
        RESEND_API_KEY: "re_test",
        VERCEL_ENV: "preview",
        EMAIL_REDIRECT_TO: "alex@jordanfitness.com",
        EMAIL_ALLOWLIST: "alex@jordanfitness.com",
      },
      fetch: async (_url, init) => {
        delivered = String(init?.body ?? "");
        return new Response(JSON.stringify({ id: "email_waiver" }), { status: 200 });
      },
      record: async () => undefined,
    });
    expect(result.status).toBe("redirected");
    expect(delivered).toContain("alex@jordanfitness.com");
    expect(delivered).not.toContain("customer@example.com");
  });
});
