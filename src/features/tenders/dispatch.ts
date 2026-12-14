import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";
import { dateLabel } from "@/features/tenders/format";
import { dueTenderReminders, reminderCopy, type TenderReminderKind } from "@/features/tenders/reminders";

/**
 * In-app bell only. The Radar ingest cron calls this. It does not send email.
 */
export async function sendTenderReminders(admin: SupabaseClient, today: string) {
  const { data, error } = await admin
    .from("tenders")
    .select("id, name, buyer, stage, assignee_id, submission_deadline")
    .not("assignee_id", "is", null)
    .in("stage", ["to_qualify", "to_bid", "bid_submitted"])
    .limit(500);
  if (error || !Array.isArray(data) || data.length === 0) return 0;
  const rows = data as {
    id: string;
    name: string;
    buyer: string;
    stage: string;
    assignee_id: string;
    submission_deadline: string | null;
  }[];
  const prior = await admin.from("tender_reminders").select("tender_id, kind").in("tender_id", rows.map((row) => row.id));
  const already = new Map<string, TenderReminderKind[]>();
  for (const row of prior.data ?? []) {
    const record = row as { tender_id?: string; kind?: TenderReminderKind };
    if (!record.tender_id || (record.kind !== "deadline_7" && record.kind !== "deadline_2")) continue;
    already.set(record.tender_id, [...(already.get(record.tender_id) ?? []), record.kind]);
  }
  let sent = 0;
  for (const row of rows) {
    const kinds = dueTenderReminders({
      stage: row.stage,
      assigneeId: row.assignee_id,
      submissionDeadline: row.submission_deadline,
      already: already.get(row.id) ?? [],
      today,
    });
    for (const kind of kinds) {
      const copy = reminderCopy(kind, row.name, row.buyer, dateLabel(row.submission_deadline) || row.submission_deadline || "");
      const reserved = await admin.from("tender_reminders").insert({
        tender_id: row.id,
        kind,
        notified_user_id: row.assignee_id,
      });
      if (reserved.error) continue;
      const note = await admin.from("notifications").insert({
        user_id: row.assignee_id,
        title: copy.title,
        body: copy.body,
        kind: "tender",
        link: `/sales/tenders/${row.id}`,
      });
      if (note.error) {
        await admin.from("tender_reminders").delete().eq("tender_id", row.id).eq("kind", kind);
        continue;
      }
      sent += 1;
    }
  }
  return sent;
}
