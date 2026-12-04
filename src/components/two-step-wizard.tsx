"use client";

import { useEffect, useId, useRef, useState, type FormEvent, type KeyboardEvent, type ReactNode, type RefObject } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/pulse/ui";
import { createClient } from "@/lib/supabase/client";
import { DEVICE_COOKIE, DEVICE_MAX_AGE, newDeviceHash } from "@/lib/two-step-device";
import {
  classifyTotpError,
  codeAttemptLocked,
  formatRecoveryCode,
  nextIntroStep,
  qrImageSrc,
  recoveryCodeError,
  stepIndex,
  totpErrorCopy,
  wizardStep,
  type WizardStart,
  type WizardStep,
} from "@/lib/two-step-wizard";

const APPS = ["Google Authenticator", "Microsoft Authenticator", "Authy", "1Password"];

export type WizardActions = {
  enroll: () => Promise<{ factorId: string; qr: string; secret: string } | { error: "start" | "network" }>;
  verifyTotp: (input: { factorId: string; code: string; remember: boolean }) => Promise<{ ok: true } | { ok: false; error: "wrong" | "expired" | "network" | "locked" }>;
  createCodes: () => Promise<{ codes: string[] | null; already: boolean; error?: "aal" | "network" | "unavailable" }>;
  confirmCodes: () => Promise<boolean>;
  redeem: (code: string) => Promise<{ ok: true; aal2: boolean } | { ok: false; error: "wrong" | "locked" | "network" }>;
};

const TITLES: Record<WizardStep, string> = {
  intro: "Protect your Jordan Pulse account",
  app: "Get an authenticator app",
  scan: "Scan this code",
  code: "Enter the code",
  recovery: "Recovery codes",
  done: "Two-step is on",
};

function readDeviceCookie() {
  if (typeof document === "undefined") return "";
  const row = document.cookie.split("; ").find((part) => part.startsWith(`${DEVICE_COOKIE}=`));
  return row ? decodeURIComponent(row.slice(DEVICE_COOKIE.length + 1)) : "";
}

function mintDeviceCookie() {
  const existing = readDeviceCookie();
  if (existing.length >= 16) return existing;
  const hash = newDeviceHash();
  document.cookie = `${DEVICE_COOKIE}=${hash}; Path=/; Max-Age=${DEVICE_MAX_AGE}; SameSite=Lax`;
  return hash;
}

async function browserActions(): Promise<WizardActions> {
  const supabase = createClient();
  return {
    async enroll() {
      try {
        const listed = await supabase.auth.mfa.listFactors();
        const stale = (listed.data?.all ?? []).filter((factor) => factor.factor_type === "totp" && factor.status !== "verified");
        for (const factor of stale) {
          await supabase.auth.mfa.unenroll({ factorId: factor.id });
        }
        let enrolled = await supabase.auth.mfa.enroll({ factorType: "totp", friendlyName: "Jordan Pulse", issuer: "Jordan Pulse" });
        if (enrolled.error || !enrolled.data?.totp?.qr_code || !enrolled.data.totp.secret) {
          const again = await supabase.auth.mfa.listFactors();
          for (const factor of again.data?.all ?? []) {
            if (factor.factor_type === "totp" && factor.status !== "verified") {
              await supabase.auth.mfa.unenroll({ factorId: factor.id });
            }
          }
          enrolled = await supabase.auth.mfa.enroll({ factorType: "totp", friendlyName: "Jordan Pulse", issuer: "Jordan Pulse" });
        }
        const image = enrolled.data?.totp?.qr_code ?? "";
        const secret = enrolled.data?.totp?.secret ?? "";
        if (enrolled.error || !enrolled.data || !image || !secret) {
          const message = enrolled.error?.message ?? "";
          return { error: classifyTotpError(message) === "network" ? "network" : "start" };
        }
        return { factorId: enrolled.data.id, qr: image, secret };
      } catch (error) {
        const message = error instanceof Error ? error.message : "";
        return { error: classifyTotpError(message) === "network" ? "network" : "start" };
      }
    },
    async verifyTotp({ factorId, code, remember }) {
      try {
        const challenge = await supabase.auth.mfa.challenge({ factorId });
        if (challenge.error || !challenge.data) {
          return { ok: false, error: classifyTotpError(challenge.error?.message ?? "") };
        }
        const verified = await supabase.auth.mfa.verify({ factorId, challengeId: challenge.data.id, code });
        if (verified.error) return { ok: false, error: classifyTotpError(verified.error.message) };
        if (remember) {
          mintDeviceCookie();
          await fetch("/auth/two-step/trust", { method: "POST" });
        }
        return { ok: true };
      } catch (error) {
        const message = error instanceof Error ? error.message : "";
        return { ok: false, error: classifyTotpError(message) };
      }
    },
    async createCodes() {
      try {
        const generated = await supabase.auth.mfa.recoveryCodes.generate({ friendlyName: "Recovery codes" });
        if (!generated.error && generated.data?.codes?.length) {
          return { codes: generated.data.codes.map((code) => formatRecoveryCode(code)), already: false };
        }
        const failure = generated.error?.code ?? "";
        const message = generated.error?.message ?? "";
        if (failure === "mfa_verified_factor_exists") return { codes: null, already: true };
        if (failure === "insufficient_aal") return { codes: null, already: false, error: "aal" };
        const disabled = failure === "mfa_recovery_codes_enroll_not_enabled" || message.toLowerCase().includes("not enabled");
        if (!disabled) {
          return { codes: null, already: false, error: classifyTotpError(message) === "network" ? "network" : "unavailable" };
        }
        const response = await fetch("/auth/two-step/recovery", { method: "POST" });
        if (!response.ok && response.status >= 500) return { codes: null, already: false, error: "network" };
        const body = (await response.json()) as { ok?: boolean; already?: boolean; codes?: string[] | null; message?: string };
        if (body.already) return { codes: null, already: true };
        if (body.ok && body.codes?.length) return { codes: body.codes.map((code) => formatRecoveryCode(code)), already: false };
        if ((body.message ?? "").includes("authenticator")) return { codes: null, already: false, error: "aal" };
        return { codes: null, already: false, error: "unavailable" };
      } catch (error) {
        const message = error instanceof Error ? error.message : "";
        return { codes: null, already: false, error: classifyTotpError(message) === "network" ? "network" : "unavailable" };
      }
    },
    async confirmCodes() {
      const response = await fetch("/auth/two-step/confirm", { method: "POST" });
      return response.ok;
    },
    async redeem(code) {
      try {
        const native = await supabase.auth.mfa.recoveryCodes.verify({ code });
        if (!native.error) return { ok: true, aal2: true };
        const failure = native.error.code ?? "";
        if (failure === "mfa_recovery_codes_locked") return { ok: false, error: "locked" };
        const fallbackAllowed = failure === "mfa_recovery_codes_verify_not_enabled" || failure === "mfa_verification_failed" || failure === "mfa_factor_not_found";
        if (!fallbackAllowed) return { ok: false, error: classifyTotpError(native.error.message) === "network" ? "network" : "wrong" };
        const response = await fetch("/auth/two-step/redeem", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ code }),
        });
        const body = (await response.json().catch(() => null)) as { ok?: boolean; aal2?: boolean; error?: "wrong" | "locked" | "network" } | null;
        if (body?.ok) return { ok: true, aal2: body.aal2 === true };
        if (body?.error === "locked" || body?.error === "network") return { ok: false, error: body.error };
        return { ok: false, error: "wrong" };
      } catch (error) {
        const message = error instanceof Error ? error.message : "";
        return { ok: false, error: classifyTotpError(message) === "network" ? "network" : "network" };
      }
    },
  };
}

export function TwoStepWizard({
  start,
  required = true,
  actions,
  onFinished,
  onClose,
}: {
  start: WizardStart;
  required?: boolean;
  actions?: WizardActions;
  onFinished?: () => void;
  onClose?: () => void;
}) {
  const router = useRouter();
  const dialogRef = useRef<HTMLDivElement>(null);
  const [step, setStep] = useState<WizardStep>(() => wizardStep(start));
  const [factorId, setFactorId] = useState(start.verifiedFactorId ?? "");
  const [qr, setQr] = useState("");
  const [secret, setSecret] = useState("");
  const [secretVisible, setSecretVisible] = useState(false);
  const [code, setCode] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [attempts, setAttempts] = useState(0);
  const [remember, setRemember] = useState(false);
  const [recoveryCodes, setRecoveryCodes] = useState<string[] | null>(null);
  const [recoveryAlready, setRecoveryAlready] = useState(start.recoveryStored);
  const [savedAck, setSavedAck] = useState(false);
  const [usingRecovery, setUsingRecovery] = useState(false);
  const [recoveryCode, setRecoveryCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [enrollGeneration, setEnrollGeneration] = useState(0);
  const actionsRef = useRef(actions);

  useEffect(() => {
    actionsRef.current = actions;
  }, [actions]);

  useEffect(() => {
    if (step !== "scan" || qr) return;
    let cancel = false;
    void (async () => {
      const enroll = actionsRef.current?.enroll ?? (await browserActions()).enroll;
      const result = await enroll();
      if (cancel) return;
      if ("error" in result) {
        setError(totpErrorCopy(result.error));
        return;
      }
      setFactorId(result.factorId);
      setQr(result.qr);
      setSecret(result.secret);
      setError(null);
    })();
    return () => {
      cancel = true;
    };
  }, [step, qr, enrollGeneration]);

  useEffect(() => {
    const previous = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    return () => previous?.focus();
  }, []);

  useEffect(() => {
    dialogRef.current?.querySelector<HTMLElement>("#two-step-title")?.focus();
  }, [step]);

  function finish() {
    setStep("done");
  }

  async function finishSetup() {
    router.refresh();
    onFinished?.();
  }

  function onDialogKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    if (event.key === "Escape") {
      event.preventDefault();
      event.stopPropagation();
      if (!required) onClose?.();
      return;
    }
    if (event.key !== "Tab") return;
    const root = dialogRef.current;
    if (!root) return;
    const items = [...root.querySelectorAll<HTMLElement>("a[href], button:not([disabled]), input:not([disabled]), [tabindex]:not([tabindex='-1'])")].filter(
      (item) => !item.hasAttribute("disabled") && item.tabIndex !== -1,
    );
    if (items.length === 0) return;
    const first = items[0];
    const last = items[items.length - 1];
    const active = document.activeElement;
    if (event.shiftKey && (active === first || !root.contains(active))) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && active === last) {
      event.preventDefault();
      first.focus();
    }
  }

  async function onVerify(event: FormEvent) {
    event.preventDefault();
    if (codeAttemptLocked(attempts) || busy) return;
    if (!/^[0-9]{6}$/.test(code.trim())) {
      setError(totpErrorCopy("wrong"));
      return;
    }
    setBusy(true);
    setError(null);
    const verify = actions?.verifyTotp ?? (await browserActions()).verifyTotp;
    const result = await verify({ factorId, code: code.trim(), remember });
    setBusy(false);
    if (!result.ok) {
      const next = attempts + 1;
      setAttempts(next);
      setError(totpErrorCopy(codeAttemptLocked(next) ? "locked" : result.error));
      return;
    }
    if (start.recoveryPending || !start.verifiedFactorId) setStep("recovery");
    else finish();
  }

  async function onCreateCodes() {
    setBusy(true);
    setError(null);
    const create = actions?.createCodes ?? (await browserActions()).createCodes;
    const result = await create();
    setBusy(false);
    if (result.error === "aal") {
      setError("Finish the authenticator step first.");
      return;
    }
    if (result.error === "network") {
      setError(totpErrorCopy("network"));
      return;
    }
    if (result.error === "unavailable") {
      setError("Recovery codes could not be created. Ask Alex.");
      return;
    }
    if (result.already || !result.codes?.length) {
      setRecoveryAlready(true);
      setRecoveryCodes(null);
      return;
    }
    setRecoveryCodes(result.codes);
    setRecoveryAlready(false);
  }

  async function onConfirmCodes() {
    if (!savedAck || busy) return;
    setBusy(true);
    const confirm = actions?.confirmCodes ?? (await browserActions()).confirmCodes;
    const ok = await confirm();
    setBusy(false);
    if (!ok) {
      setError("Those codes could not be confirmed.");
      return;
    }
    finish();
  }

  async function onRedeem(event: FormEvent) {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    setError(null);
    const redeem = actions?.redeem ?? (await browserActions()).redeem;
    const result = await redeem(recoveryCode);
    setBusy(false);
    if (!result.ok) {
      setError(recoveryCodeError(result.error));
      return;
    }
    if (result.aal2) finish();
    else void finishSetup();
  }

  return (
    <TwoStepWizardScreen
      dialogRef={dialogRef}
      step={step}
      required={required}
      qr={qr}
      secret={secret}
      secretVisible={secretVisible}
      code={code}
      error={error}
      locked={codeAttemptLocked(attempts)}
      remember={remember}
      recoveryCodes={recoveryCodes}
      recoveryAlready={recoveryAlready}
      savedAck={savedAck}
      usingRecovery={usingRecovery}
      recoveryCode={recoveryCode}
      showRecoveryOption={Boolean(start.verifiedFactorId) && !start.sessionAssured}
      busy={busy}
      onKeyDown={onDialogKeyDown}
      onContinue={() => {
        setError(null);
        if (step === "scan" && !qr) return;
        if (step === "done") {
          void finishSetup();
          return;
        }
        const next = nextIntroStep(step);
        setStep(next);
      }}
      onClose={onClose}
      onCode={setCode}
      onRemember={setRemember}
      onVerify={onVerify}
      onRevealSecret={() => setSecretVisible((current) => !current)}
      onRetryEnroll={() => {
        setQr("");
        setSecret("");
        setError(null);
        setEnrollGeneration((current) => current + 1);
      }}
      onCreateCodes={() => void onCreateCodes()}
      onAck={setSavedAck}
      onConfirmCodes={() => void onConfirmCodes()}
      onUseRecovery={() => {
        setUsingRecovery(true);
        setError(null);
      }}
      onUseAuthenticator={() => {
        setUsingRecovery(false);
        setError(null);
      }}
      onRecoveryCode={setRecoveryCode}
      onRedeem={onRedeem}
      onResetAttempts={() => {
        setAttempts(0);
        setError(null);
        setCode("");
      }}
    />
  );
}

export function TwoStepWizardScreen({
  dialogRef,
  step,
  required,
  qr,
  secret,
  secretVisible,
  code,
  error,
  locked,
  remember,
  recoveryCodes,
  recoveryAlready,
  savedAck,
  usingRecovery,
  recoveryCode,
  showRecoveryOption,
  busy,
  onKeyDown,
  onContinue,
  onClose,
  onCode,
  onRemember,
  onVerify,
  onRevealSecret,
  onRetryEnroll,
  onCreateCodes,
  onAck,
  onConfirmCodes,
  onUseRecovery,
  onUseAuthenticator,
  onRecoveryCode,
  onRedeem,
  onResetAttempts,
}: {
  dialogRef?: RefObject<HTMLDivElement | null>;
  step: WizardStep;
  required: boolean;
  qr: string;
  secret: string;
  secretVisible: boolean;
  code: string;
  error: string | null;
  locked: boolean;
  remember: boolean;
  recoveryCodes: string[] | null;
  recoveryAlready: boolean;
  savedAck: boolean;
  usingRecovery: boolean;
  recoveryCode: string;
  showRecoveryOption: boolean;
  busy: boolean;
  onKeyDown?: (event: KeyboardEvent<HTMLDivElement>) => void;
  onContinue?: () => void;
  onClose?: () => void;
  onCode?: (value: string) => void;
  onRemember?: (value: boolean) => void;
  onVerify?: (event: FormEvent) => void;
  onRevealSecret?: () => void;
  onRetryEnroll?: () => void;
  onCreateCodes?: () => void;
  onAck?: (value: boolean) => void;
  onConfirmCodes?: () => void;
  onUseRecovery?: () => void;
  onUseAuthenticator?: () => void;
  onRecoveryCode?: (value: string) => void;
  onRedeem?: (event: FormEvent) => void;
  onResetAttempts?: () => void;
}) {
  const errorId = useId();
  const fileUrl = recoveryCodes ? `data:text/plain;charset=utf-8,${encodeURIComponent(`${recoveryCodes.join("\n")}\n`)}` : "";

  return (
    <div className="fixed inset-0 z-[80] flex items-end justify-center bg-black/60 p-4 pb-[max(1rem,env(safe-area-inset-bottom))] sm:items-center">
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="two-step-title"
        aria-describedby={error ? errorId : undefined}
        tabIndex={-1}
        onKeyDown={onKeyDown}
        data-step={step}
        className="motion-safe:animate-in motion-safe:fade-in motion-safe:zoom-in-95 motion-safe:duration-200 motion-reduce:animate-none w-full max-w-md rounded-3xl bg-card text-ink shadow-2xl ring-1 ring-line outline-none"
      >
        <div className="max-h-[calc(100dvh-2rem)] overflow-y-auto px-6 py-7 sm:px-8">
          <p className="text-xs font-semibold uppercase tracking-[0.18em] text-grey">Step {stepIndex(step)} of 6</p>
          <h1 id="two-step-title" tabIndex={-1} className="mt-3 font-sans text-2xl font-semibold tracking-tight text-ink outline-none">
            {step === "code" && usingRecovery ? "Recovery code" : TITLES[step]}
          </h1>
          <div className="mt-6">
            {step === "intro" || step === "app" || step === "done" ? (
              <div className="space-y-6">
                {step === "app" ? (
                  <ul className="space-y-2">
                    {APPS.map((name) => (
                      <li key={name} className="flex min-h-11 items-center rounded-2xl border border-line bg-field px-4 text-sm font-semibold">
                        {name}
                      </li>
                    ))}
                  </ul>
                ) : null}
                <Button type="button" className="w-full" onClick={onContinue}>
                  Continue
                </Button>
              </div>
            ) : null}

            {step === "scan" ? (
              <div className="space-y-4">
                {qr ? (
                  // eslint-disable-next-line @next/next/no-img-element -- Supabase returns the authenticator QR as an SVG data URL.
                  <img src={qrImageSrc(qr)} alt="Authenticator setup code" className="mx-auto size-44 rounded-2xl bg-white p-3" />
                ) : (
                  <p className="flex min-h-44 items-center justify-center text-sm font-semibold text-grey">{error ? "No code yet" : "Preparing the code"}</p>
                )}
                {secretVisible && secret ? <p className="break-all rounded-2xl bg-field px-3 py-3 text-center font-mono text-sm">{secret}</p> : null}
                <div className="flex flex-col gap-2">
                  <Button type="button" variant="secondary" className="w-full" onClick={onRevealSecret} disabled={!secret}>
                    {secretVisible ? "Hide setup key" : "Show setup key"}
                  </Button>
                  <Button
                    type="button"
                    variant="secondary"
                    className="w-full"
                    disabled={!secret}
                    onClick={() => {
                      if (secret) void navigator.clipboard?.writeText(secret);
                    }}
                  >
                    Copy setup key
                  </Button>
                </div>
                {error ? <ErrorLine id={errorId}>{error}</ErrorLine> : null}
                {error && !qr ? (
                  <Button type="button" variant="secondary" className="w-full" onClick={onRetryEnroll}>
                    Try again
                  </Button>
                ) : (
                  <Button type="button" className="w-full" disabled={!qr || busy} onClick={onContinue}>
                    Continue
                  </Button>
                )}
              </div>
            ) : null}

            {step === "code" && !usingRecovery ? (
              <form className="space-y-4" onSubmit={onVerify}>
                <label className="block text-sm font-semibold" htmlFor="two-step-code">
                  Code
                  <input
                    id="two-step-code"
                    value={code}
                    onChange={(event) => onCode?.(event.target.value.replace(/\D/g, "").slice(0, 6))}
                    inputMode="numeric"
                    autoComplete="one-time-code"
                    pattern="[0-9]*"
                    maxLength={6}
                    disabled={locked}
                    aria-invalid={error ? true : undefined}
                    aria-describedby={error ? errorId : undefined}
                    className="mt-2 h-11 w-full rounded-2xl border border-line bg-field px-3 text-center font-mono text-lg tracking-[0.4em] text-ink outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
                  />
                </label>
                <label className="flex min-h-11 items-center gap-3 text-sm font-semibold">
                  <input type="checkbox" className="size-5" checked={remember} onChange={(event) => onRemember?.(event.target.checked)} />
                  Remember this browser
                </label>
                {error ? <ErrorLine id={errorId}>{error}</ErrorLine> : null}
                {locked ? (
                  <Button type="button" variant="secondary" className="w-full" onClick={onResetAttempts}>
                    Try again
                  </Button>
                ) : (
                  <Button type="submit" className="w-full" disabled={busy}>
                    {busy ? "Please wait..." : "Continue"}
                  </Button>
                )}
                {showRecoveryOption ? (
                  <button type="button" className="min-h-11 w-full text-sm font-semibold underline decoration-red underline-offset-4" onClick={onUseRecovery}>
                    Use a recovery code
                  </button>
                ) : null}
              </form>
            ) : null}

            {step === "code" && usingRecovery ? (
              <form className="space-y-4" onSubmit={onRedeem}>
                <label className="block text-sm font-semibold" htmlFor="two-step-recovery-code">
                  Recovery code
                  <input
                    id="two-step-recovery-code"
                    value={recoveryCode}
                    onChange={(event) => onRecoveryCode?.(event.target.value)}
                    autoComplete="one-time-code"
                    className="mt-2 h-11 w-full rounded-2xl border border-line bg-field px-3 font-mono text-base text-ink outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
                  />
                </label>
                {error ? <ErrorLine id={errorId}>{error}</ErrorLine> : null}
                <Button type="submit" className="w-full" disabled={busy || recoveryCode.trim().length === 0}>
                  {busy ? "Please wait..." : "Continue"}
                </Button>
                <button type="button" className="min-h-11 w-full text-sm font-semibold underline decoration-red underline-offset-4" onClick={onUseAuthenticator}>
                  Use authenticator code
                </button>
              </form>
            ) : null}

            {step === "recovery" ? (
              <div className="space-y-4">
                {recoveryCodes?.length ? (
                  <ul className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                    {recoveryCodes.map((item) => (
                      <li key={item} className="flex min-h-11 items-center justify-center rounded-2xl bg-field px-3 font-mono text-sm">
                        {item}
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="text-sm font-semibold text-grey">{recoveryAlready ? "Codes were saved and cannot be shown again." : "No codes yet"}</p>
                )}
                {recoveryCodes?.length ? (
                  <div className="flex flex-col gap-2">
                    <Button type="button" variant="secondary" className="w-full" onClick={() => void navigator.clipboard?.writeText(recoveryCodes.join("\n"))}>
                      Copy
                    </Button>
                    <a href={fileUrl} download="jordan-pulse-recovery-codes.txt" className="inline-flex min-h-11 w-full items-center justify-center rounded-full border border-line bg-card px-4 text-base font-semibold">
                      Download
                    </a>
                  </div>
                ) : null}
                {!recoveryCodes?.length && !recoveryAlready ? (
                  <Button type="button" className="w-full" disabled={busy} onClick={onCreateCodes}>
                    {busy ? "Please wait..." : "Create codes"}
                  </Button>
                ) : null}
                <label className="flex min-h-11 items-center gap-3 text-sm font-semibold">
                  <input type="checkbox" className="size-5" checked={savedAck} onChange={(event) => onAck?.(event.target.checked)} />
                  I have saved these codes
                </label>
                {error ? <ErrorLine id={errorId}>{error}</ErrorLine> : null}
                <Button type="button" className="w-full" disabled={!savedAck || busy || (!recoveryCodes?.length && !recoveryAlready)} onClick={onConfirmCodes}>
                  Continue
                </Button>
              </div>
            ) : null}
          </div>
          <div className="mt-8 flex items-center justify-between gap-3 border-t border-line pt-4">
            <p className="text-sm text-grey">Need help? Ask Alex.</p>
            <div className="flex items-center gap-2">
              {required ? null : (
                <button type="button" className="min-h-11 px-3 text-sm font-semibold" onClick={onClose}>
                  Close
                </button>
              )}
              <form action="/auth/sign-out" method="post">
                <button type="submit" className="min-h-11 px-3 text-sm font-semibold">
                  Sign out
                </button>
              </form>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

function ErrorLine({ id, children }: { id: string; children: ReactNode }) {
  return (
    <p id={id} role="alert" className="text-sm font-semibold text-ink">
      {children}
    </p>
  );
}
