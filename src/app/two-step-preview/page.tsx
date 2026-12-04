import { notFound } from "next/navigation";
import { connection } from "next/server";
import { TwoStepWizardScreen } from "@/components/two-step-wizard";
import { isFixtureMode } from "@/lib/env";
import type { WizardStep } from "@/lib/two-step-wizard";

const STEPS: WizardStep[] = ["intro", "app", "scan", "code", "recovery", "done"];

const QR = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><rect width="100" height="100" fill="white"/><rect x="8" y="8" width="28" height="28" fill="#111"/><rect x="64" y="8" width="28" height="28" fill="#111"/><rect x="8" y="64" width="28" height="28" fill="#111"/><rect x="40" y="40" width="20" height="20" fill="#ce0037"/></svg>',
)}`;

export default async function TwoStepPreviewPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  await connection();
  if (!isFixtureMode()) notFound();
  const params = await searchParams;
  const requested = typeof params.step === "string" ? params.step : "intro";
  const step = STEPS.includes(requested as WizardStep) ? (requested as WizardStep) : "intro";
  const showError = params.error === "1";
  return (
    <TwoStepWizardScreen
      step={step}
      required
      qr={step === "scan" || step === "code" ? QR : ""}
      secret="ABCD EFGH IJKL MNOP"
      secretVisible={step === "scan"}
      code={step === "code" ? "123456" : ""}
      error={showError ? "That code was not accepted." : null}
      locked={false}
      remember={false}
      recoveryCodes={step === "recovery" ? ["ABCD-EFGH-IJKL", "MNOP-QRST-UVWX", "2345-6789-ABCD", "EFGH-IJKL-MNOP"] : null}
      recoveryAlready={false}
      savedAck={false}
      usingRecovery={false}
      recoveryCode=""
      showRecoveryOption={step === "code"}
      busy={false}
    />
  );
}
