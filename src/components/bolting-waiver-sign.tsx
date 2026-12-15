"use client";

import { useActionState } from "react";
import { Button, Input } from "@/components/pulse/ui";
import { signBoltingWaiver, type WaiverSignState } from "@/features/waiver/actions";

function ukDate(value: string) {
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(value);
  if (!match) return "";
  return `${match[3]}/${match[2]}/${match[1]}`;
}

export function BoltingWaiverSign({
  token,
  body,
  signed = null,
}: {
  token: string;
  body: string;
  signed?: { signerName: string; signedAt: string } | null;
}) {
  const [state, action, pending] = useActionState(signBoltingWaiver, null as WaiverSignState);
  if (signed || state?.ok) {
    const name = state?.signerName || signed?.signerName || "";
    const when = ukDate(state?.signedAt || signed?.signedAt || "");
    return (
      <div className="space-y-2">
        <h2 className="font-display text-3xl">Waiver signed</h2>
        <p className="text-sm font-semibold">{[name, when].filter(Boolean).join(" · ")}</p>
      </div>
    );
  }

  return (
    <form action={action} className="space-y-4">
      <input type="hidden" name="token" value={token} />
      <pre className="whitespace-pre-wrap font-sans text-sm leading-6 text-ink">{body}</pre>
      <label className="block space-y-1.5">
        <span className="block text-sm font-semibold">Full name</span>
        <Input name="name" autoComplete="name" required />
      </label>
      <label className="flex items-center gap-3 text-sm font-semibold">
        <input name="agreed" type="checkbox" required className="size-4 accent-primary" />
        I agree to this waiver
      </label>
      {state?.message ? <p role="alert" className="text-sm">{state.message}</p> : null}
      <Button type="submit" disabled={pending}>{pending ? "Signing..." : "Sign"}</Button>
    </form>
  );
}
