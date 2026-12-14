import { OPEN_STAGES, type Stage } from "@/features/tenders/model";
import { asDay, daysUntil } from "@/features/tenders/dates";

export type TenderReminderKind = "deadline_7" | "deadline_2";

const OPEN = new Set<string>(OPEN_STAGES);

export function dueTenderReminders(input: {
  stage: string;
  assigneeId: string | null;
  submissionDeadline: string | null;
  already: TenderReminderKind[];
  today: string;
}) {
  if (!input.assigneeId || !OPEN.has(input.stage)) return [] as TenderReminderKind[];
  const day = asDay(input.submissionDeadline);
  const days = daysUntil(input.today, day);
  if (days == null) return [] as TenderReminderKind[];
  const sent = new Set(input.already);
  const due: TenderReminderKind[] = [];
  if (days >= 3 && days <= 7 && !sent.has("deadline_7")) due.push("deadline_7");
  if (days >= 0 && days <= 2 && !sent.has("deadline_2")) due.push("deadline_2");
  return due;
}

export function reminderCopy(kind: TenderReminderKind, name: string, buyer: string, when: string) {
  const title = kind === "deadline_7" ? "Tender deadline in 7 days" : "Tender deadline in 2 days";
  const who = buyer.trim() ? `${name}. ${buyer}.` : `${name}.`;
  return { title, body: `${who} Deadline ${when}.` };
}

export function deadlineBadge(stage: string, submissionDeadline: string | null, today: string): "overdue" | "due_soon" | null {
  if (!OPEN.has(stage)) return null;
  const days = daysUntil(today, asDay(submissionDeadline));
  if (days == null) return null;
  if (days < 0) return "overdue";
  if (days <= 7) return "due_soon";
  return null;
}

export function isOpenStage(stage: string): stage is Stage {
  return OPEN.has(stage);
}
