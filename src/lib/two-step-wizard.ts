export const MAX_CODE_ATTEMPTS = 5;

export type WizardStep = "intro" | "app" | "scan" | "code" | "done";

export type WizardStart = {
  verifiedFactorId: string | null;
  unverifiedFactorId: string | null;
  /** True once this session is aal2 or otherwise not two-step due. */
  sessionAssured: boolean;
  /** This browser session already left the introduction. Absent on a first open. */
  passedIntro?: boolean;
};

/** Session cookie, no Max-Age, so a new browser session starts at the intro. */
export const INTRO_COOKIE = "pulse-two-step-intro";

export type TotpFactor = {
  id: string;
  factor_type?: string;
  status?: string;
};

/** This tab's setup key. It is not sent to the server. */
export const SETUP_SESSION_KEY = "pulse-two-step-setup";

export type SetupSession = {
  passedIntro: boolean;
  factorId?: string;
  qr?: string;
  secret?: string;
};

export function readSetupSession(storage: Pick<Storage, "getItem"> | null): SetupSession {
  if (!storage) return { passedIntro: false };
  try {
    const raw = storage.getItem(SETUP_SESSION_KEY);
    if (!raw) return { passedIntro: false };
    const parsed = JSON.parse(raw) as Partial<SetupSession>;
    if (parsed.passedIntro !== true) return { passedIntro: false };
    return {
      passedIntro: true,
      factorId: typeof parsed.factorId === "string" ? parsed.factorId : undefined,
      qr: typeof parsed.qr === "string" ? parsed.qr : undefined,
      secret: typeof parsed.secret === "string" ? parsed.secret : undefined,
    };
  } catch {
    return { passedIntro: false };
  }
}

export function writeSetupSession(storage: Pick<Storage, "setItem"> | null, session: SetupSession) {
  storage?.setItem(SETUP_SESSION_KEY, JSON.stringify(session));
}

export function clearSetupSession(storage: Pick<Storage, "removeItem"> | null) {
  storage?.removeItem(SETUP_SESSION_KEY);
}

export function wizardStep(start: WizardStart): WizardStep {
  if (start.verifiedFactorId && !start.sessionAssured) return "code";
  if (start.passedIntro && start.unverifiedFactorId && !start.sessionAssured) return "scan";
  if (!start.sessionAssured) return "intro";
  return "done";
}

/** The QR from this tab, only when it still matches the pending factor. */
export function rememberedScan(start: WizardStart, memory: SetupSession) {
  if (!memory.factorId || !memory.qr || !memory.secret) return null;
  if (memory.factorId !== start.unverifiedFactorId) return null;
  if (wizardStep({ ...start, passedIntro: start.passedIntro || memory.passedIntro }) !== "scan") return null;
  return { factorId: memory.factorId, qr: memory.qr, secret: memory.secret };
}

export function stepIndex(step: WizardStep) {
  return ["intro", "app", "scan", "code", "done"].indexOf(step) + 1;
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

export function qrImageSrc(qr: string) {
  const value = qr.trim();
  if (!value) return "";
  if (value.startsWith("data:") || value.startsWith("http://") || value.startsWith("https://")) return value;
  if (value.startsWith("<svg")) return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(value)}`;
  return value;
}
