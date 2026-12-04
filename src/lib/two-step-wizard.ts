export const MAX_CODE_ATTEMPTS = 5;

const RECOVERY_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

export type WizardStep = "intro" | "app" | "scan" | "code" | "recovery" | "done";

export type WizardStart = {
  verifiedFactorId: string | null;
  unverifiedFactorId: string | null;
  recoveryPending: boolean;
  recoveryStored: boolean;
  /** True once this session is aal2 or otherwise not two-step due. */
  sessionAssured: boolean;
};

export type TotpFactor = {
  id: string;
  factor_type?: string;
  status?: string;
};

export function wizardStep(start: WizardStart): WizardStep {
  if (start.sessionAssured && start.recoveryPending) return "recovery";
  if (start.verifiedFactorId && !start.sessionAssured) return "code";
  if (start.unverifiedFactorId) return "scan";
  if (!start.verifiedFactorId) return "intro";
  return "done";
}

export function stepIndex(step: WizardStep) {
  return ["intro", "app", "scan", "code", "recovery", "done"].indexOf(step) + 1;
}

export function nextIntroStep(step: WizardStep): WizardStep {
  if (step === "intro") return "app";
  if (step === "app") return "scan";
  if (step === "scan") return "code";
  return step;
}

export function pickTotpFactors(factors: TotpFactor[]) {
  const totp = factors.filter((factor) => factor.factor_type === "totp" && factor.id);
  return {
    verifiedFactorId: totp.find((factor) => factor.status === "verified")?.id ?? null,
    unverifiedFactorId: totp.find((factor) => factor.status !== "verified")?.id ?? null,
  };
}

export function codeAttemptLocked(attempts: number) {
  return attempts >= MAX_CODE_ATTEMPTS;
}

export function totpErrorCopy(kind: "wrong" | "expired" | "network" | "locked" | "start") {
  if (kind === "expired") return "That code has expired. Enter the new one.";
  if (kind === "network") return "Check your connection and try again.";
  if (kind === "locked") return "Too many attempts. Wait, then try again.";
  if (kind === "start") return "The authenticator could not be started. Try again.";
  return "That code was not accepted.";
}

export function classifyTotpError(message: string): "wrong" | "expired" | "network" | "locked" {
  const text = message.toLowerCase();
  if (text.includes("expired")) return "expired";
  if (text.includes("too many") || text.includes("locked") || text.includes("rate")) return "locked";
  if (text.includes("network") || text.includes("fetch") || text.includes("failed to fetch") || text.includes("timeout")) return "network";
  return "wrong";
}

export function normalizeRecoveryCode(code: string) {
  return code.replace(/[\s-]/g, "").toUpperCase();
}

export function formatRecoveryCode(code: string) {
  const raw = code.replace(/[\s-]/g, "");
  const groups = raw.match(/.{1,4}/g);
  return groups ? groups.join("-") : raw;
}

export function generateRecoveryCodes(count = 8) {
  return Array.from({ length: count }, () => {
    const bytes = crypto.getRandomValues(new Uint8Array(12));
    let raw = "";
    for (const byte of bytes) {
      raw += RECOVERY_ALPHABET[byte % RECOVERY_ALPHABET.length];
    }
    return formatRecoveryCode(raw);
  });
}

export function qrImageSrc(qr: string) {
  const value = qr.trim();
  if (!value) return "";
  if (value.startsWith("data:") || value.startsWith("http://") || value.startsWith("https://")) return value;
  if (value.startsWith("<svg")) return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(value)}`;
  return value;
}

export function recoveryCodeError(kind: "wrong" | "locked" | "network") {
  if (kind === "locked") return "Too many attempts. Wait, then try again.";
  if (kind === "network") return "Check your connection and try again.";
  return "That recovery code was not accepted.";
}
