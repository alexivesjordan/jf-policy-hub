import { cookies, headers } from "next/headers";
import type { ReactNode } from "react";
import { TwoStepWizard } from "@/components/two-step-wizard";
import { isFixtureMode, isSupabaseConfigured } from "@/lib/env";
import { createClient } from "@/lib/supabase/server";
import { isTwoStepExemptPath } from "@/lib/two-step-gate";
import { pickTotpFactors, type TotpFactor } from "@/lib/two-step-wizard";

export async function TwoStepFrame({ children }: { children: ReactNode }) {
  if (!isSupabaseConfigured() && !isFixtureMode()) return children;
  const path = (await headers()).get("x-pathname") ?? "";
  if (path && isTwoStepExemptPath(path)) return children;

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return children;

  const store = await cookies();
  const trust = store.get("pulse-device")?.value ?? "";
  const [dueResult, trustedResult, statusResult] = await Promise.all([
    supabase.rpc("two_step_due"),
    trust ? supabase.rpc("device_trusted", { p_hash: trust }) : Promise.resolve({ data: false }),
    supabase.rpc("two_step_recovery_status"),
  ]);

  const due = dueResult.data === true;
  const trusted = trustedResult.data === true;
  let pending = false;
  let stored = false;
  if (statusResult.data && typeof statusResult.data === "object") {
    const row = statusResult.data as { pending?: boolean; stored?: boolean };
    pending = row.pending === true;
    stored = row.stored === true;
  }

  if (due && !trusted) {
    const opened = await supabase.rpc("two_step_setup_open");
    if (opened.data === true) pending = true;
  }

  if (!pending && !(due && !trusted)) return children;

  let factors: TotpFactor[] = [];
  try {
    const listed = await supabase.auth.mfa.listFactors();
    factors = (listed.data?.all ?? []) as TotpFactor[];
  } catch {
    factors = [];
  }
  const picked = pickTotpFactors(factors);
  const nativeStored = factors.some((factor) => factor.factor_type === "recovery_code" && factor.status === "verified");

  return (
    <TwoStepWizard
      required
      start={{
        verifiedFactorId: picked.verifiedFactorId,
        unverifiedFactorId: picked.unverifiedFactorId,
        recoveryPending: pending,
        recoveryStored: stored || nativeStored,
        sessionAssured: !due,
      }}
    />
  );
}
