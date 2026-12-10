export const RESET_REASON_MIN = 8;

export type TotpFactorRecord = {
  id: string;
  factor_type?: string;
  status?: string;
};

export type FactorAdmin = {
  listFactors: (userId: string) => Promise<{ factors: TotpFactorRecord[]; error?: string }>;
  deleteFactor: (userId: string, factorId: string) => Promise<{ error?: string; missing?: boolean }>;
};

export type ResetDeps = {
  authorize: (targetId: string, reason: string) => Promise<{ ok: true; email: string } | { ok: false; message: string }>;
  removeFactors: (userId: string) => Promise<{ ok: true } | { ok: false; message: string }>;
  commit: (targetId: string, reason: string) => Promise<{ ok: true; email: string } | { ok: false; message: string }>;
  notify: (email: string) => Promise<"sent" | "skipped" | "failed">;
};

const FACTOR_LIST_FAILED = "The authenticator could not be listed. Try again.";
const FACTOR_DELETE_FAILED = "The authenticator could not be removed. Try again.";
const COMMIT_AFTER_DELETE = "The authenticator was removed, but the reset did not finish. Try again.";

export function factorAlreadyGone(error: { message?: string; status?: number; code?: string } | null | undefined) {
  if (!error) return false;
  if (error.status === 404) return true;
  const text = `${error.code ?? ""} ${error.message ?? ""}`.toLowerCase();
  return text.includes("not found") || text.includes("not_found");
}

export async function removeTotpFactors(admin: FactorAdmin, userId: string): Promise<{ ok: true } | { ok: false; message: string }> {
  const listed = await admin.listFactors(userId);
  if (listed.error) return { ok: false, message: FACTOR_LIST_FAILED };
  const totp = listed.factors.filter((factor) => factor.factor_type === "totp" && factor.id);
  for (const factor of totp) {
    const removed = await admin.deleteFactor(userId, factor.id);
    if (removed.missing) continue;
    if (removed.error) return { ok: false, message: FACTOR_DELETE_FAILED };
  }
  return { ok: true };
}

export async function runOwnerTwoStepReset(
  input: { targetId: string; reason: string },
  deps: ResetDeps,
): Promise<{ ok: boolean; message: string }> {
  const reason = input.reason.trim();
  const targetId = input.targetId.trim();
  if (!targetId) return { ok: false, message: "That person was not found." };
  if (reason.length < RESET_REASON_MIN) return { ok: false, message: "Add a reason." };

  const checked = await deps.authorize(targetId, reason);
  if (!checked.ok) return checked;

  const factors = await deps.removeFactors(targetId);
  if (!factors.ok) return factors;

  const committed = await deps.commit(targetId, reason);
  if (!committed.ok) return { ok: false, message: committed.message || COMMIT_AFTER_DELETE };

  const email = committed.email.trim();
  if (!email) return { ok: true, message: "Two-step was reset. The email was not sent." };
  const sent = await deps.notify(email);
  if (sent === "sent") return { ok: true, message: "Two-step was reset. They have been emailed." };
  return { ok: true, message: "Two-step was reset. The email was not sent." };
}

export { COMMIT_AFTER_DELETE };
