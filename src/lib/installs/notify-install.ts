import "server-only";

import { deliverPulseEmail } from "@/lib/email/deliver";
import { deliverNotices, noticesFor, type InstallNoticeKind, type NoticeAudience } from "@/lib/installs/notices";
import { siteUrl } from "@/lib/site-url";
import { createAdminClient } from "@/lib/supabase/admin";

/** Staff notices after a booking. A send failure must not undo the booking. */
export async function notifyInstallBooked(installId: string) {
  await notify(installId, "booked");
}

/** Ops notice for a long install that is waiting to be confirmed. */
export async function notifyInstallRequested(installId: string) {
  await notify(installId, "requested");
}

/** Staff notices after the customer sends the access form. A send failure must not undo the save. */
export async function notifyAccessCompleted(installId: string, answers: Record<string, unknown>, acceptedName?: string | null) {
  await notify(installId, "access_completed", answers, acceptedName);
}

async function notify(installId: string, kind: InstallNoticeKind, answers?: Record<string, unknown>, acceptedName?: string | null) {
  try {
    const admin = createAdminClient();
    if (!admin) {
      console.error("Install notification skipped");
      return;
    }
    const loaded = await admin.rpc("install_notification_audience", { p_install: installId });
    if (loaded.error || !loaded.data || typeof loaded.data !== "object") {
      console.error("Install notification audience was not read");
      return;
    }
    const emails = noticesFor({
      kind,
      installId,
      origin: siteUrl(),
      audience: loaded.data as NoticeAudience,
      answers,
      acceptedName,
    });
    await deliverNotices(emails, deliverPulseEmail);
  } catch {
    console.error("Install notification failed", kind);
  }
}
