import "server-only";

import { createHash } from "node:crypto";
import { normalizeRecoveryCode } from "@/lib/two-step-wizard";

/** Same SHA-256 hex as core.code_hash, of the normalised recovery code. */
export function recoveryCodeHash(code: string) {
  return createHash("sha256").update(normalizeRecoveryCode(code), "utf8").digest("hex");
}
