import { describe, expect, it } from "vitest";
import { isPublicPath, isTwoStepExemptPath, shouldDenyTwoStepRequest } from "@/lib/two-step-gate";
import { codeAttemptLocked, pickTotpFactors, rememberedScan, totpErrorCopy, wizardStep } from "@/lib/two-step-wizard";

describe("two-step gate", () => {
  it("does not treat a due user's page as a settings redirect", () => {
    expect(shouldDenyTwoStepRequest({ pathname: "/sales/installs", nextAction: false })).toBe(false);
    expect(shouldDenyTwoStepRequest({ pathname: "/settings/account/security", nextAction: false })).toBe(false);
  });

  it("fails closed for protected API calls and server actions", () => {
    expect(shouldDenyTwoStepRequest({ pathname: "/api/logistics/pack-estimate", nextAction: false })).toBe(true);
    expect(shouldDenyTwoStepRequest({ pathname: "/sales/installs", nextAction: true })).toBe(true);
  });

  it("leaves public, cron, webhook, auth, and preview routes alone", () => {
    for (const pathname of [
      "/login",
      "/auth/sign-out",
      "/auth/two-step/trust",
      "/auth/confirm",
      "/api/access/media/sign",
      "/api/policies/1",
      "/track/example-token",
      "/api/track/media/example-token/photo",
      "/api/sales/radar/ingest",
      "/api/orbit/inbound-email",
      "/two-step-preview",
      "/visit/token",
      "/waiver/token",
    ]) {
      expect(isTwoStepExemptPath(pathname), pathname).toBe(true);
      expect(shouldDenyTwoStepRequest({ pathname, nextAction: true }), pathname).toBe(false);
    }
    expect(isPublicPath("/login")).toBe(true);
    expect(isPublicPath("/sales")).toBe(false);
  });
});

describe("wizard step from server state", () => {
  it("starts at the introduction when nothing is enrolled", () => {
    expect(
      wizardStep({
        verifiedFactorId: null,
        unverifiedFactorId: null,
        sessionAssured: false,
      }),
    ).toBe("intro");
  });

  it("starts at the introduction when a pending factor exists and this tab has not passed it", () => {
    expect(
      wizardStep({
        verifiedFactorId: null,
        unverifiedFactorId: "factor-pending",
        sessionAssured: false,
      }),
    ).toBe("intro");
  });

  it("returns to the QR step only after this tab has passed the introduction", () => {
    expect(
      wizardStep({
        verifiedFactorId: null,
        unverifiedFactorId: "factor-pending",
        sessionAssured: false,
        passedIntro: true,
      }),
    ).toBe("scan");
  });

  it("asks for a code when a verified factor is not yet assured", () => {
    expect(
      wizardStep({
        verifiedFactorId: "factor-live",
        unverifiedFactorId: "factor-stale",
        sessionAssured: false,
      }),
    ).toBe("code");
  });

  it("is finished once the session is assured", () => {
    expect(
      wizardStep({
        verifiedFactorId: "factor-live",
        unverifiedFactorId: null,
        sessionAssured: true,
      }),
    ).toBe("done");
  });

  it("reuses a saved setup key only when it belongs to the pending factor", () => {
    const start = { verifiedFactorId: null, unverifiedFactorId: "factor-pending", sessionAssured: false };
    expect(rememberedScan(start, { passedIntro: true, factorId: "factor-pending", qr: "data:image/svg+xml,abc", secret: "SECRETKEY" })).toEqual({
      factorId: "factor-pending",
      qr: "data:image/svg+xml,abc",
      secret: "SECRETKEY",
    });
    expect(rememberedScan(start, { passedIntro: true, factorId: "other-factor", qr: "data:image/svg+xml,abc", secret: "SECRETKEY" })).toBeNull();
    expect(rememberedScan(start, { passedIntro: false, factorId: "factor-pending", qr: "data:image/svg+xml,abc", secret: "SECRETKEY" })).toBeNull();
  });

  it("reads unverified factors from the full list", () => {
    expect(
      pickTotpFactors([
        { id: "verified", factor_type: "totp", status: "verified" },
        { id: "stale", factor_type: "totp", status: "unverified" },
        { id: "phone", factor_type: "phone", status: "unverified" },
      ]),
    ).toEqual({ verifiedFactorId: "verified", unverifiedFactorId: "stale" });
  });

  it("locks the code step after five attempts and keeps plain copy", () => {
    expect(codeAttemptLocked(4)).toBe(false);
    expect(codeAttemptLocked(5)).toBe(true);
    expect(totpErrorCopy("wrong")).toBe("That code was not accepted.");
    expect(totpErrorCopy("expired")).toBe("That code has expired. Enter the new one.");
    expect(totpErrorCopy("network")).toBe("Check your connection and try again.");
    expect(totpErrorCopy("locked")).toBe("Too many attempts. Wait, then try again.");
  });
});
