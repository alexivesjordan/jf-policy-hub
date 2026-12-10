"use client";

import { useActionState } from "react";
import { resetWorkspaceTwoStep } from "@/features/workspace/reset-two-step-action";
import { RESET_REASON_MIN } from "@/features/workspace/reset-two-step";
import { Button, TextArea } from "@/components/pulse/ui";

export function ResetTwoStepForm({ userId, name }: { userId: string; name: string }) {
  const [state, action, pending] = useActionState(resetWorkspaceTwoStep, null);
  return (
    <form
      action={action}
      className="space-y-3"
      onSubmit={(event) => {
        if (!window.confirm(`Reset two-step for ${name}? They will set it up again the next time they sign in.`)) event.preventDefault();
      }}
    >
      <h2 className="font-sans text-sm font-semibold text-ink">Reset two-step</h2>
      <input type="hidden" name="userId" value={userId} />
      <label className="block text-sm font-semibold text-ink">
        Reason
        <TextArea name="reason" required minLength={RESET_REASON_MIN} className="mt-2 font-sans" aria-label="Reason" />
      </label>
      <Button type="submit" variant="secondary" disabled={pending}>
        {pending ? "Resetting" : "Reset two-step"}
      </Button>
      {state?.message ? <p className="text-sm font-semibold text-ink">{state.message}</p> : null}
    </form>
  );
}
