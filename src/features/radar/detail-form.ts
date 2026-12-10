import { OUTREACH_OPTIONS } from "@/features/radar/labels";
import { OUTREACH_STATUSES } from "@/features/radar/types";

const UUID = /^[0-9a-f-]{36}$/i;
const DAY = /^\d{4}-\d{2}-\d{2}$/;

export type SalesPatch = {
  outreach_status: (typeof OUTREACH_STATUSES)[number];
  next_follow_up: string | null;
  sales_notes: string | null;
  owner_id: string | null;
};

export function parseSalesPatch(input: { outreach: string; followUp: string; notes: string; ownerId: string }): { ok: true; patch: SalesPatch } | { ok: false; message: string } {
  if (!OUTREACH_OPTIONS.some((item) => item[0] === input.outreach)) return { ok: false, message: "Choose an outreach status." };
  const followUp = input.followUp.trim();
  if (followUp && !DAY.test(followUp)) return { ok: false, message: "Choose a follow-up date." };
  const notes = input.notes.trim();
  if (notes.length > 5000) return { ok: false, message: "Notes are limited to 5000 characters." };
  const ownerId = input.ownerId.trim();
  if (ownerId && !UUID.test(ownerId)) return { ok: false, message: "Choose a sales colleague." };
  return {
    ok: true,
    patch: {
      outreach_status: input.outreach as SalesPatch["outreach_status"],
      next_follow_up: followUp || null,
      sales_notes: notes || null,
      owner_id: ownerId || null,
    },
  };
}

export function parseTaskTitle(title: string) {
  const trimmed = title.trim();
  if (trimmed.length < 1 || trimmed.length > 200) return { ok: false as const, message: "Name the task." };
  return { ok: true as const, title: trimmed };
}

export function parseRejectReason(reason: string) {
  const trimmed = reason.trim();
  if (trimmed.length < 3 || trimmed.length > 500) return { ok: false as const, message: "Add a reason." };
  return { ok: true as const, reason: trimmed };
}
