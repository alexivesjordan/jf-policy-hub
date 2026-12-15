import "server-only";

import { deliverPulseEmail } from "@/lib/email/deliver";
import { messageFromError } from "@/lib/errors";
import { renderWaiverBody, waiverBodyHash, waiverDate, waiverLetter } from "@/lib/installs/bolting-waiver";
import { generatePulseToken } from "@/lib/pulse/token-hash";
import { siteUrl } from "@/lib/site-url";
import { createClient } from "@/lib/supabase/server";

const WAIVER_DAYS = 30;

export type WaiverIssueResult = {
  ok: boolean;
  message: string;
  status: string | null;
};

type PreparedWaiver = {
  action?: string;
  email?: string;
  customerName?: string;
  siteAddress?: string;
  orderNumber?: string;
  templateVersion?: number;
  templateBody?: string;
  detail?: string;
  status?: string;
};

/** Sends only through deliverPulseEmail. Outside production that redirects to an allowlisted address or does not send. */
export async function issueBoltingWaiver(installId: string, resend = false): Promise<WaiverIssueResult> {
  const supabase = await createClient();
  const prepared = await supabase.rpc("bolting_waiver_prepare", { p_install: installId, p_resend: resend });
  if (prepared.error) {
    return { ok: false, message: messageFromError(prepared.error, "Could not send the waiver."), status: null };
  }
  const row = (prepared.data ?? null) as PreparedWaiver | null;
  if (!row || row.action === "skip" || row.action === "not_required" || row.action === "signed" || row.action === "sent") {
    return { ok: true, message: "", status: row?.status ?? (row?.action === "not_required" ? "not_required" : null) };
  }
  if (row.action === "not_sent") {
    return { ok: true, message: "Waiver not sent. No customer email.", status: "not_sent" };
  }
  if (row.action !== "send" || !row.email || !row.templateBody) {
    return { ok: false, message: "Could not send the waiver.", status: null };
  }

  const issued = generatePulseToken();
  const body = renderWaiverBody(row.templateBody, {
    customerName: row.customerName ?? "",
    siteAddress: row.siteAddress ?? "",
    orderNumber: row.orderNumber ?? "",
    date: waiverDate(),
  });
  const staged = await supabase.rpc("bolting_waiver_stage", {
    p_install: installId,
    p_token_hash: issued.hashHex,
    p_body: body,
    p_sha256: waiverBodyHash(body),
    p_version: row.templateVersion ?? 1,
    p_expires: new Date(Date.now() + WAIVER_DAYS * 24 * 60 * 60 * 1000).toISOString(),
  });
  if (staged.error) {
    return { ok: false, message: messageFromError(staged.error, "Could not send the waiver."), status: null };
  }

  const letter = waiverLetter({
    customerName: row.customerName ?? "",
    siteAddress: row.siteAddress ?? "",
    orderNumber: row.orderNumber ?? "",
    url: `${siteUrl()}/waiver/${issued.token}`,
  });
  const sent = await deliverPulseEmail({
    to: row.email,
    subject: letter.subject,
    template: "bolting_waiver",
    installId,
    text: letter.text,
    html: letter.html,
  });
  const delivered = sent.status === "sent" || sent.status === "redirected";
  const marked = await supabase.rpc("bolting_waiver_mark", {
    p_install: installId,
    p_sent: delivered,
    p_detail: delivered ? null : "The waiver email was not sent.",
  });
  if (marked.error) {
    return { ok: false, message: messageFromError(marked.error, "Could not send the waiver."), status: delivered ? "sent" : "not_sent" };
  }
  if (!delivered) return { ok: true, message: "The waiver email was not sent.", status: "not_sent" };
  return { ok: true, message: resend ? "Waiver sent." : "", status: "sent" };
}
