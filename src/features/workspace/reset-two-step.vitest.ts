import { describe, expect, it, vi } from "vitest";
import {
  factorAlreadyGone,
  removeTotpFactors,
  runOwnerTwoStepReset,
  type FactorAdmin,
  type ResetDeps,
} from "@/features/workspace/reset-two-step";

function deps(overrides: Partial<ResetDeps> = {}): ResetDeps & { calls: string[] } {
  const calls: string[] = [];
  return {
    calls,
    async authorize() {
      calls.push("authorize");
      return { ok: true, email: "sam@jordanfitness.com" };
    },
    async removeFactors() {
      calls.push("factors");
      return { ok: true };
    },
    async commit() {
      calls.push("commit");
      return { ok: true, email: "sam@jordanfitness.com" };
    },
    async notify() {
      calls.push("email");
      return "sent";
    },
    ...overrides,
  };
}

describe("owner reset server action", () => {
  it("does not call the admin API when the reason is missing", async () => {
    const wired = deps();
    const result = await runOwnerTwoStepReset({ targetId: "person-1", reason: "  short " }, wired);
    expect(result).toEqual({ ok: false, message: "Add a reason." });
    expect(wired.calls).toEqual([]);
  });

  it("stops before deleting factors when the database refuses", async () => {
    const wired = deps({
      async authorize() {
        return { ok: false, message: "Only an owner can reset two-step." };
      },
    });
    const result = await runOwnerTwoStepReset({ targetId: "person-1", reason: "Lost their authenticator" }, wired);
    expect(result.ok).toBe(false);
    expect(wired.calls).toEqual([]);
  });

  it("deletes every TOTP factor and treats a missing factor as already gone", async () => {
    const deleted: string[] = [];
    const admin: FactorAdmin = {
      async listFactors() {
        return {
          factors: [
            { id: "totp-1", factor_type: "totp", status: "verified" },
            { id: "totp-2", factor_type: "totp", status: "unverified" },
            { id: "phone-1", factor_type: "phone", status: "verified" },
          ],
        };
      },
      async deleteFactor(_userId, factorId) {
        deleted.push(factorId);
        if (factorId === "totp-2") return { missing: true };
        return {};
      },
    };
    await expect(removeTotpFactors(admin, "person-1")).resolves.toEqual({ ok: true });
    expect(deleted).toEqual(["totp-1", "totp-2"]);
    expect(factorAlreadyGone({ status: 404, message: "Factor not found" })).toBe(true);
    expect(factorAlreadyGone({ message: "rate limit" })).toBe(false);
  });

  it("does not commit when a factor delete fails, and retries cleanly when the list is empty", async () => {
    const wired = deps({
      async removeFactors() {
        return { ok: false, message: "The authenticator could not be removed. Try again." };
      },
    });
    const failed = await runOwnerTwoStepReset({ targetId: "person-1", reason: "Lost their authenticator" }, wired);
    expect(failed).toEqual({ ok: false, message: "The authenticator could not be removed. Try again." });
    expect(wired.calls).toEqual(["authorize"]);

    const admin: FactorAdmin = {
      listFactors: vi.fn(async () => ({ factors: [], error: "list" })),
      deleteFactor: vi.fn(async () => ({})),
    };
    await expect(removeTotpFactors(admin, "person-1")).resolves.toEqual({
      ok: false,
      message: "The authenticator could not be listed. Try again.",
    });
    expect(admin.deleteFactor).not.toHaveBeenCalled();

    const retry = deps({
      async removeFactors() {
        return { ok: true };
      },
    });
    const again = await runOwnerTwoStepReset({ targetId: "person-1", reason: "Lost their authenticator" }, retry);
    expect(again.ok).toBe(true);
    expect(retry.calls).toEqual(["authorize", "commit", "email"]);
  });

  it("asks for a retry when the database commit fails after the factors are gone", async () => {
    const wired = deps({
      async commit() {
        return { ok: false, message: "" };
      },
    });
    const result = await runOwnerTwoStepReset({ targetId: "person-1", reason: "Lost their authenticator" }, wired);
    expect(result).toEqual({
      ok: false,
      message: "The authenticator was removed, but the reset did not finish. Try again.",
    });
    expect(wired.calls).not.toContain("email");
  });

  it("finishes the reset when email is skipped", async () => {
    const wired = deps({
      async notify() {
        return "skipped";
      },
    });
    const result = await runOwnerTwoStepReset({ targetId: "person-1", reason: "Lost their authenticator" }, wired);
    expect(result).toEqual({ ok: true, message: "Two-step was reset. The email was not sent." });
  });

  it("says the email was sent when delivery is accepted", async () => {
    const result = await runOwnerTwoStepReset({ targetId: "person-1", reason: "Lost their authenticator" }, deps());
    expect(result).toEqual({ ok: true, message: "Two-step was reset. They have been emailed." });
  });
});
