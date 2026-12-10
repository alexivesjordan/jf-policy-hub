"use server";

import { revalidatePath } from "next/cache";
import { requireWorkspaceAdmin } from "@/lib/auth";
import { hasServiceRole } from "@/lib/env";
import { messageFromError } from "@/lib/errors";
import { deliverPulseEmail } from "@/lib/email/deliver";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import { emailSendAccepted } from "@/lib/two-step-email";
import {
  factorAlreadyGone,
  removeTotpFactors,
  runOwnerTwoStepReset,
  type FactorAdmin,
} from "@/features/workspace/reset-two-step";

export type ResetTwoStepState = { ok: boolean; message: string } | null;

function clean(value: FormDataEntryValue | null) {
  return typeof value === "string" ? value.trim() : "";
}

function resetPayload(data: unknown): { email: string } | null {
  if (!data || typeof data !== "object" || !("email" in data)) return null;
  const email = (data as { email?: unknown }).email;
  return { email: typeof email === "string" ? email : "" };
}

export async function resetWorkspaceTwoStep(_prev: ResetTwoStepState, formData: FormData): Promise<ResetTwoStepState> {
  const profile = await requireWorkspaceAdmin();
  if (profile.workspace_role !== "owner") return { ok: false, message: "Only an owner can reset two-step." };
  const targetId = clean(formData.get("userId"));
  const reason = clean(formData.get("reason"));
  if (!hasServiceRole()) {
    return { ok: false, message: "Removing the authenticator needs SUPABASE_SERVICE_ROLE_KEY on the server." };
  }

  const supabase = await createClient();
  const result = await runOwnerTwoStepReset(
    { targetId, reason },
    {
      async authorize(id, text) {
        const checked = await supabase.rpc("two_step_owner_reset", { p_target: id, p_reason: text, p_commit: false });
        if (checked.error || !resetPayload(checked.data)) {
          return { ok: false, message: messageFromError(checked.error, "Could not reset two-step.") };
        }
        return { ok: true, email: resetPayload(checked.data)?.email ?? "" };
      },
      async removeFactors(id) {
        const admin = createAdminClient();
        if (!admin) return { ok: false, message: "Removing the authenticator needs SUPABASE_SERVICE_ROLE_KEY on the server." };
        return removeTotpFactors(adminFactorClient(admin), id);
      },
      async commit(id, text) {
        const committed = await supabase.rpc("two_step_owner_reset", { p_target: id, p_reason: text, p_commit: true });
        const payload = resetPayload(committed.data);
        if (committed.error || !payload) {
          return { ok: false, message: "The authenticator was removed, but the reset did not finish. Try again." };
        }
        return { ok: true, email: payload.email };
      },
      async notify(email) {
        try {
          const sent = await deliverPulseEmail({
            to: email,
            subject: "Your Jordan Pulse two-step was reset",
            template: "two-step-reset",
            text: "Two-step sign-in on your Jordan Pulse account was reset. The next time you sign in, set it up again.",
            html: "<p>Two-step sign-in on your Jordan Pulse account was reset. The next time you sign in, set it up again.</p>",
          });
          return emailSendAccepted(sent.status) ? "sent" : "skipped";
        } catch {
          return "failed";
        }
      },
    },
  );

  if (result.ok) {
    revalidatePath("/settings/workspace/security");
    revalidatePath(`/settings/workspace/members/${targetId}`);
  }
  return result;
}

function adminFactorClient(admin: NonNullable<ReturnType<typeof createAdminClient>>): FactorAdmin {
  return {
    async listFactors(userId) {
      const listed = await admin.auth.admin.mfa.listFactors({ userId });
      if (listed.error) return { factors: [], error: "list" };
      return { factors: listed.data?.factors ?? [] };
    },
    async deleteFactor(userId, factorId) {
      const removed = await admin.auth.admin.mfa.deleteFactor({ id: factorId, userId });
      if (!removed.error) return {};
      if (factorAlreadyGone(removed.error)) return { missing: true };
      return { error: "delete" };
    },
  };
}
