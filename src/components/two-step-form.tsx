"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Button, Input } from "@/components/pulse/ui";
import { TwoStepWizard } from "@/components/two-step-wizard";
import { confirmSignInCode, sendSignInCode } from "@/features/account/two-step-actions";
import { createClient } from "@/lib/supabase/client";
import { pickTotpFactors } from "@/lib/two-step-wizard";

export function TwoStepManage({ enroll = false }: { enroll?: boolean }) {
  const router = useRouter();
  const [verifiedId, setVerifiedId] = useState<string | null>(null);
  const [unverifiedId, setUnverifiedId] = useState<string | null>(null);
  const [stored, setStored] = useState(false);
  const [ready, setReady] = useState(false);
  const [wizard, setWizard] = useState<"setup" | "codes" | null>(enroll ? "setup" : null);
  const [emailCode, setEmailCode] = useState("");
  const [emailReady, setEmailReady] = useState(false);
  const [emailMessage, setEmailMessage] = useState<string | null>(null);
  const [emailPending, setEmailPending] = useState(false);

  useEffect(() => {
    let cancel = false;
    const supabase = createClient();
    void Promise.all([supabase.auth.mfa.listFactors(), supabase.rpc("two_step_recovery_status")]).then(([listed, status]) => {
      if (cancel) return;
      const picked = pickTotpFactors(listed.data?.all ?? []);
      setVerifiedId(picked.verifiedFactorId);
      setUnverifiedId(picked.unverifiedFactorId);
      const row = status.data as { stored?: boolean } | null;
      setStored(row?.stored === true || (listed.data?.all ?? []).some((factor) => factor.factor_type === "recovery_code" && factor.status === "verified"));
      setReady(true);
      setWizard((current) => {
        if (picked.verifiedFactorId && enroll && current === "setup") return null;
        if (enroll && !picked.verifiedFactorId) return "setup";
        return current;
      });
    });
    return () => {
      cancel = true;
    };
  }, [enroll]);

  return (
    <div className="max-w-md space-y-8">
      <div className="space-y-4">
        <h3 className="text-sm font-semibold">Authenticator app</h3>
        {!ready ? <p className="text-sm font-semibold text-grey">Checking two-step</p> : null}
        {ready && verifiedId ? <p className="text-sm font-semibold">Authenticator app is on</p> : null}
        {ready && !verifiedId ? <p className="text-sm font-semibold text-grey">{unverifiedId ? "Setup did not finish" : "No authenticator app yet"}</p> : null}
        {ready && verifiedId ? <p className="text-sm font-semibold">{stored ? "Recovery codes saved" : "No recovery codes yet"}</p> : null}
        {ready && !verifiedId ? (
          <Button type="button" className="min-h-11" onClick={() => setWizard("setup")}>
            Set up
          </Button>
        ) : null}
        {ready && verifiedId && !stored ? (
          <Button type="button" variant="secondary" className="min-h-11" onClick={() => setWizard("codes")}>
            Create recovery codes
          </Button>
        ) : null}
      </div>

      <form
        className="space-y-4"
        onSubmit={async (event) => {
          event.preventDefault();
          setEmailPending(true);
          setEmailMessage(null);
          if (!emailReady) {
            const sent = await sendSignInCode();
            setEmailPending(false);
            setEmailMessage(sent.message);
            if (sent.ok) setEmailReady(true);
            return;
          }
          const checked = await confirmSignInCode(emailCode);
          setEmailPending(false);
          setEmailMessage(checked.message);
        }}
      >
        <h3 className="text-sm font-semibold">Email a code</h3>
        <p className="text-sm text-grey">An email code does not open salaries or cases.</p>
        {emailMessage ? <p className="text-sm font-semibold">{emailMessage}</p> : null}
        {emailReady ? (
          <label className="block text-sm font-semibold">
            Code
            <Input className="mt-1" inputMode="numeric" autoComplete="one-time-code" value={emailCode} onChange={(event) => setEmailCode(event.target.value)} aria-label="Email code" />
          </label>
        ) : null}
        <Button type="submit" disabled={emailPending} className="min-h-11">
          {emailPending ? "Please wait..." : emailReady ? "Confirm" : "Email me a code"}
        </Button>
      </form>

      {wizard ? (
        <TwoStepWizard
          required={false}
          start={
            wizard === "codes"
              ? {
                  verifiedFactorId: verifiedId,
                  unverifiedFactorId: null,
                  recoveryPending: true,
                  recoveryStored: false,
                  sessionAssured: true,
                }
              : {
                  verifiedFactorId: verifiedId,
                  unverifiedFactorId: unverifiedId,
                  recoveryPending: true,
                  recoveryStored: stored,
                  sessionAssured: false,
                }
          }
          onClose={() => setWizard(null)}
          onFinished={() => {
            setWizard(null);
            router.refresh();
          }}
        />
      ) : null}
    </div>
  );
}
