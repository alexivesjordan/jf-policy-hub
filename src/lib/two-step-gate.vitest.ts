import { describe, expect, it } from "vitest";
import { isPublicPath, isTwoStepExemptPath, shouldDenyTwoStepRequest } from "@/lib/two-step-gate";
import { codeAttemptLocked, pickTotpFactors, totpErrorCopy, wizardStep } from "@/lib/two-step-wizard";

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
      "/api/sales/radar/ingest",
      "/api/orbit/inbound-email",
      "/two-step-preview",
      "/visit/token",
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
        recoveryPending: true,
        recoveryStored: false,
        sessionAssured: false,
      }),
    ).toBe("intro");
  });

  it("resumes on the QR step when an unverified factor exists", () => {
    expect(
      wizardStep({
        verifiedFactorId: null,
        unverifiedFactorId: "factor-pending",
        recoveryPending: true,
        recoveryStored: false,
        sessionAssured: false,
      }),
    ).toBe("scan");
  });

  it("asks for a code when a verified factor is not yet assured", () => {
    expect(
      wizardStep({
        verifiedFactorId: "factor-live",
        unverifiedFactorId: "factor-stale",
        recoveryPending: true,
        recoveryStored: false,
        sessionAssured: false,
      }),
    ).toBe("code");
  });

  it("returns to recovery codes after verification until they are confirmed", () => {
    expect(
      wizardStep({
        verifiedFactorId: "factor-live",
        unverifiedFactorId: null,
        recoveryPending: true,
        recoveryStored: false,
        sessionAssured: true,
      }),
    ).toBe("recovery");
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
