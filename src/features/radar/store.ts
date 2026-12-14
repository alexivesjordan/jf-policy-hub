import type { SupabaseClient } from "@supabase/supabase-js";
import { noticeKey, ocidKey } from "@/features/radar/dedupe";
import type { NoticeWrite } from "@/features/radar/plan";

export async function loadExistingNotices(
  admin: SupabaseClient,
  notices: { source: string; noticeId: string; ocid: string | null }[],
) {
  const keys = new Set<string>();
  const ocids = new Map<string, string>();
  const ids = [...new Set(notices.map((notice) => notice.noticeId).filter(Boolean))];
  for (let index = 0; index < ids.length; index += 100) {
    const slice = ids.slice(index, index + 100);
    if (slice.length === 0) continue;
    const { data, error } = await admin.from("radar_opportunities").select("source, notice_id, ocid").in("notice_id", slice);
    if (error) throw new Error("Could not read existing notices.");
    absorbExisting(data, keys, ocids);
  }
  const ocidValues = [...new Set(notices.map((notice) => notice.ocid).filter((ocid): ocid is string => Boolean(ocid)))];
  for (let index = 0; index < ocidValues.length; index += 100) {
    const slice = ocidValues.slice(index, index + 100);
    if (slice.length === 0) continue;
    const { data, error } = await admin.from("radar_opportunities").select("source, notice_id, ocid").in("ocid", slice);
    if (error) throw new Error("Could not read existing notices.");
    absorbExisting(data, keys, ocids);
  }
  return { keys, ocids };
}

function absorbExisting(data: unknown, keys: Set<string>, ocids: Map<string, string>) {
  if (!Array.isArray(data)) return;
  for (const row of data) {
    const record = row as { source?: string; notice_id?: string; ocid?: string | null };
    if (!record.source || !record.notice_id) continue;
    keys.add(noticeKey({ source: record.source, noticeId: record.notice_id }));
    if (!record.ocid) continue;
    const key = ocidKey({ source: record.source, ocid: record.ocid });
    if (key && !ocids.has(key)) ocids.set(key, record.notice_id);
  }
}

export async function saveNoticeWrites(admin: SupabaseClient, writes: NoticeWrite[]) {
  for (let index = 0; index < writes.length; index += 40) {
    const slice = writes.slice(index, index + 40);
    const { error } = await admin.from("radar_opportunities").upsert(slice, { onConflict: "source,notice_id" });
    if (error) throw new Error("Could not store notices.");
  }
}

export async function recordRadarRun(admin: SupabaseClient, row: {
  source: string;
  started: string;
  read: number;
  inserted: number;
  updated: number;
  skipped: number;
  truncated: boolean;
  error: string | null;
  windowStart?: string | null;
  windowEnd?: string | null;
}) {
  await admin.from("radar_runs").insert({
    source: row.source,
    started_at: row.started,
    finished_at: new Date().toISOString(),
    read: row.read,
    inserted: row.inserted,
    updated: row.updated,
    skipped: row.skipped,
    truncated: row.truncated,
    error_text: row.error,
    window_start: row.windowStart ?? null,
    window_end: row.windowEnd ?? null,
  });
}
