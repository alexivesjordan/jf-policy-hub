import { cookies, headers } from "next/headers";
import type { ReactNode } from "react";
import { TwoStepWizard } from "@/components/two-step-wizard";
import { isFixtureMode, isSupabaseConfigured } from "@/lib/env";
import { createClient } from "@/lib/supabase/server";
import { isTwoStepExemptPath } from "@/lib/two-step-gate";
import { INTRO_COOKIE, pickTotpFactors, type TotpFactor } from "@/lib/two-step-wizard";

export async function TwoStepFrame({ children }: { children: ReactNode }) {
  if (!isSupabaseConfigured() && !isFixtureMode()) return children;
  const path = (await headers()).get("x-pathname") ?? "";
  if (path && isTwoStepExemptPath(path)) return children;

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return children;

  await supabase.rpc("two_step_reset_clear");

  const store = await cookies();
  const trust = store.get("pulse-device")?.value ?? "";
  const [dueResult, trustedResult] = await Promise.all([
    supabase.rpc("two_step_due"),
    trust ? supabase.rpc("device_trusted", { p_hash: trust }) : Promise.resolve({ data: false }),
  ]);

  const due = dueResult.data === true;
  const trusted = trustedResult.data === true;
  if (!(due && !trusted)) return children;

  let factors: TotpFactor[] = [];
  try {
    const listed = await supabase.auth.mfa.listFactors();
    factors = (listed.data?.all ?? []) as TotpFactor[];
  } catch {
    factors = [];
  }
  const picked = pickTotpFactors(factors);

  return (
    <TwoStepWizard
      required
      start={{
        verifiedFactorId: picked.verifiedFactorId,
        unverifiedFactorId: picked.unverifiedFactorId,
        sessionAssured: !due,
        passedIntro: store.get(INTRO_COOKIE)?.value === "1",
      }}
    />
  );
}
