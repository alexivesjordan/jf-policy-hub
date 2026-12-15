"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/pulse/ui";
import { resendBoltingWaiver, sendBoltingWaiver } from "@/features/sales/install-actions";
import { waiverStatusText, type WaiverView } from "@/lib/installs/bolting-waiver";

export function InstallWaiverPanel({
  installId,
  waiver,
  canSend,
  documentUrl,
}: {
  installId: string;
  waiver: WaiverView | null;
  canSend: boolean;
  documentUrl?: string | null;
}) {
  const router = useRouter();
  const [pending, setPending] = useState<"send" | "resend" | null>(null);
  const [message, setMessage] = useState("");
  if (!waiver?.status || waiver.kitBolted == null) return null;
  const email = waiver.contactEmail?.trim() ?? "";
  const failed = waiver.status === "not_sent" && Boolean(email);
  const missingEmail = waiver.status === "not_sent" && !email;

  async function run(kind: "send" | "resend") {
    setPending(kind);
    const result = kind === "send" ? await sendBoltingWaiver(installId) : await resendBoltingWaiver(installId);
    setMessage(result.message);
    setPending(null);
    if (result.ok) router.refresh();
  }

  return (
    <section className="rounded-3xl border border-line bg-card px-5 py-4">
      <h2 className="font-display text-2xl">Waiver</h2>
      <dl className="mt-2 space-y-1 text-sm">
        <div className="flex items-baseline justify-between gap-3">
          <dt className="text-grey">Does kit need bolting down?</dt>
          <dd className="text-right font-semibold">{waiver.kitBolted ? "Yes" : "No"}</dd>
        </div>
        <div className="flex items-baseline justify-between gap-3">
          <dt className="text-grey">Waiver status</dt>
          <dd className="text-right font-semibold">{waiverStatusText(waiver)}</dd>
        </div>
      </dl>
      {missingEmail ? <p className="mt-3 text-sm font-semibold">Waiver not sent. No customer email.</p> : null}
      {failed && waiver.detail ? <p role="alert" className="mt-3 text-sm">{waiver.detail}</p> : null}
      {canSend && failed ? (
        <div className="mt-3">
          <Button type="button" variant="secondary" disabled={pending !== null} onClick={() => void run("send")}>
            {pending === "send" ? "Sending..." : "Send waiver"}
          </Button>
        </div>
      ) : null}
      {canSend && waiver.status === "sent" ? (
        <div className="mt-3">
          <Button type="button" variant="secondary" disabled={pending !== null} onClick={() => void run("resend")}>
            {pending === "resend" ? "Sending..." : "Resend waiver"}
          </Button>
        </div>
      ) : null}
      {waiver.status === "signed" && documentUrl ? (
        <p className="mt-3 text-sm">
          <a className="hover-link font-semibold underline decoration-primary" href={documentUrl}>Signed waiver</a>
        </p>
      ) : null}
      {waiver.status === "signed" && !documentUrl ? <p className="mt-3 text-sm">Signed waiver file is not available.</p> : null}
      {message ? <p role="status" className="mt-3 text-sm">{message}</p> : null}
    </section>
  );
}
