import { Suspense } from "react";
import { PageHeader } from "@/components/pulse/page-header";
import { Button } from "@/components/pulse/ui";
import { TwoStepResetAudit, type TwoStepResetAuditRow } from "@/components/two-step-reset-audit";
import { setTwoStepEnforcement } from "@/features/account/two-step-actions";
import { requireUser } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { oneParam } from "@/lib/utils";
import { redirect } from "next/navigation";

export const instant = false;
export const metadata = { title: "Security policy" };

export default function WorkspaceSecurityPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  return (
    <Suspense fallback={null}>
      <SecurityPolicy searchParams={searchParams} />
    </Suspense>
  );
}

async function SecurityPolicy({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const profile = await requireUser();
  if (profile.workspace_role !== "owner") redirect("/settings/account/security");
  const params = await searchParams;
  const supabase = await createClient();
  const [{ data }, auditResult] = await Promise.all([
    supabase.rpc("two_step_enforcement"),
    supabase.rpc("two_step_reset_audit_list"),
  ]);
  const enabled = data !== false;
  const audits = parseResetAudit(auditResult.data);
  return (
    <div className="max-w-3xl space-y-10">
      <div className="max-w-lg space-y-4">
        <PageHeader eyebrow="Pulse Settings" title="Security" />
        {oneParam(params.saved) === "1" ? <p className="text-sm font-semibold">Saved.</p> : null}
        {oneParam(params.error) === "1" ? <p className="text-sm font-semibold">Could not save that.</p> : null}
        <form action={setTwoStepEnforcement} className="space-y-4">
          <label className="flex min-h-11 items-center gap-2 text-sm font-semibold">
            <input name="enforcement" type="checkbox" defaultChecked={enabled} className="size-5" />
            Require two-step sign-in
          </label>
          <p className="text-sm text-grey">When this is off, nobody is sent to set it up.</p>
          <Button type="submit">Save</Button>
        </form>
      </div>
      <section className="space-y-4">
        <h2 className="font-sans text-sm font-semibold">Two-step resets</h2>
        {auditResult.error ? <p className="text-sm font-semibold">Could not load resets.</p> : <TwoStepResetAudit rows={audits} />}
      </section>
    </div>
  );
}

function parseResetAudit(data: unknown): TwoStepResetAuditRow[] {
  if (!Array.isArray(data)) return [];
  return data.flatMap((item) => {
    if (!item || typeof item !== "object") return [];
    const row = item as Partial<TwoStepResetAuditRow>;
    if (typeof row.id !== "string" || typeof row.created_at !== "string") return [];
    return [{
      id: row.id,
      created_at: row.created_at,
      actor_name: typeof row.actor_name === "string" ? row.actor_name : "",
      target_name: typeof row.target_name === "string" ? row.target_name : "",
      target_email: typeof row.target_email === "string" ? row.target_email : "",
      reason: typeof row.reason === "string" ? row.reason : "",
      result: typeof row.result === "string" ? row.result : "",
    }];
  });
}
