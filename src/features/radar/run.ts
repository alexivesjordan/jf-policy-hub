import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";
import { DEFAULT_RADAR_SETTINGS } from "@/features/radar/defaults";
import { FEED_STAGES, fetchReleasePages, feedUrl, ingestWindow, parseReleases } from "@/features/radar/feed";
import { fetchPlanitNotices, planitChangedFrom, planitResumeFrom, planitSlices } from "@/features/radar/planit";
import { lookupPostcode } from "@/features/radar/region";
import { noticeKey } from "@/features/radar/dedupe";
import { planNoticeWrites, type NoticeWrite } from "@/features/radar/plan";
import { screenNewWrites } from "@/features/radar/screen";
import { recomputeStoredOpportunities } from "@/features/radar/recompute";
import { formatUkDate } from "@/features/radar/present";
import { deadlineDay, dueReminders, londonDay, reminderCopy } from "@/features/radar/reminders";
import { sendTenderReminders } from "@/features/tenders/dispatch";
import type { RadarScoringConfig, RadarSource, ReminderKind } from "@/features/radar/types";

type SourceResult = {
  ok: boolean;
  pages: number;
  read: number;
  truncated: boolean;
  error: string | null;
};

function asConfig(row: unknown): RadarScoringConfig {
  if (!row || typeof row !== "object") return DEFAULT_RADAR_SETTINGS;
  const record = row as {
    keywords?: unknown;
    cpv_codes?: unknown;
    value_bands?: unknown;
    exclusions?: unknown;
  };
  const keywords = Array.isArray(record.keywords) ? record.keywords.filter((item): item is string => typeof item === "string") : [];
  const cpvCodes = Array.isArray(record.cpv_codes) ? record.cpv_codes.filter((item): item is string => typeof item === "string") : [];
  const exclusions = Array.isArray(record.exclusions) ? record.exclusions.filter((item): item is string => typeof item === "string") : DEFAULT_RADAR_SETTINGS.exclusions;
  const valueBands = Array.isArray(record.value_bands)
    ? record.value_bands.flatMap((item) => {
        if (!item || typeof item !== "object") return [];
        const band = item as { label?: unknown; min?: unknown; max?: unknown; points?: unknown };
        const label = typeof band.label === "string" ? band.label : "";
        const points = Number(band.points);
        if (!label || !Number.isFinite(points)) return [];
        return [{
          label,
          min: band.min == null ? null : Number(band.min),
          max: band.max == null ? null : Number(band.max),
          points,
        }];
      })
    : [];
  if (keywords.length === 0) return DEFAULT_RADAR_SETTINGS;
  return { ...DEFAULT_RADAR_SETTINGS, keywords, cpvCodes, valueBands, exclusions };
}

async function loadSettings(admin: SupabaseClient) {
  const { data } = await admin.from("radar_settings").select("keywords, cpv_codes, value_bands, exclusions").eq("id", true).maybeSingle();
  return asConfig(data);
}

async function existingKeys(admin: SupabaseClient, notices: { source: string; noticeId: string }[]) {
  const keys = new Set<string>();
  const ids = [...new Set(notices.map((notice) => notice.noticeId))];
  for (let index = 0; index < ids.length; index += 100) {
    const slice = ids.slice(index, index + 100);
    if (slice.length === 0) continue;
    const { data, error } = await admin.from("radar_opportunities").select("source, notice_id").in("notice_id", slice);
    if (error) throw new Error("Could not read existing notices.");
    for (const row of data ?? []) {
      const record = row as { source?: string; notice_id?: string };
      if (record.source && record.notice_id) keys.add(noticeKey({ source: record.source, noticeId: record.notice_id }));
    }
  }
  return keys;
}

async function saveWrites(admin: SupabaseClient, writes: NoticeWrite[]) {
  for (let index = 0; index < writes.length; index += 40) {
    const slice = writes.slice(index, index + 40);
    const { error } = await admin.from("radar_opportunities").upsert(slice, { onConflict: "source,notice_id" });
    if (error) throw new Error("Could not store notices.");
  }
}

type ScreenTally = { screened: number; rejected: number; warning: string | null };

async function saveScreened(admin: SupabaseClient, writes: NoticeWrite[], known: Set<string>, tally: ScreenTally) {
  let next = writes;
  try {
    const screened = await screenNewWrites({ writes, existingKeys: known });
    next = screened.writes;
    tally.screened += screened.screened;
    tally.rejected += screened.rejected;
    if (screened.warning && !tally.warning) {
      tally.warning = screened.warning;
      console.warn(screened.warning);
    }
  } catch {
    if (!tally.warning) {
      tally.warning = "Radar screening failed and was skipped.";
      console.warn(tally.warning);
    }
  }
  await saveWrites(admin, next);
}

async function readSource(source: "find-a-tender" | "contracts-finder", from: string, fetchImpl: typeof fetch): Promise<{ result: SourceResult; notices: ReturnType<typeof parseReleases>["notices"] }> {
  const notices: ReturnType<typeof parseReleases>["notices"] = [];
  let pages = 0;
  let read = 0;
  let truncated = false;
  const errors: string[] = [];
  for (const stage of FEED_STAGES) {
    try {
      const batch = await fetchReleasePages(source, feedUrl(source, from, stage), fetchImpl);
      pages += batch.pages;
      read += batch.releases.length;
      truncated = truncated || batch.truncated;
      notices.push(...parseReleases(source, batch.releases).notices);
    } catch (error) {
      errors.push(error instanceof Error ? error.message : "The tender feed failed.");
    }
  }
  return {
    result: {
      ok: errors.length < FEED_STAGES.length,
      pages,
      read,
      truncated,
      error: errors.length ? errors.join(" ") : null,
    },
    notices,
  };
}

async function lastPlanitWindowEnd(admin: SupabaseClient) {
  const { data, error } = await admin
    .from("radar_runs")
    .select("window_end")
    .eq("source", "planit")
    .is("error_text", null)
    .not("window_end", "is", null)
    .order("window_end", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (error || !data || typeof data !== "object") return null;
  const end = (data as { window_end?: string }).window_end;
  return typeof end === "string" ? end.slice(0, 10) : null;
}

async function lastPlanitSuccess(admin: SupabaseClient) {
  const { data, error } = await admin
    .from("radar_runs")
    .select("finished_at")
    .eq("source", "planit")
    .is("error_text", null)
    .order("finished_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (error || !data || typeof data !== "object") return null;
  const stamp = (data as { finished_at?: string }).finished_at;
  const date = stamp ? new Date(stamp) : null;
  return date && Number.isFinite(date.valueOf()) ? date : null;
}

async function enrichRegions(notices: Awaited<ReturnType<typeof readSource>>["notices"], fetchImpl: typeof fetch) {
  const cache = new Map<string, { region: string | null; place: string | null } | null>();
  let lookups = 0;
  for (const notice of notices) {
    if (!notice.postcode || lookups >= 40) continue;
    const key = notice.postcode.replace(/\s+/g, "").toUpperCase();
    if (!cache.has(key)) {
      lookups += 1;
      try {
        cache.set(key, await lookupPostcode(notice.postcode, fetchImpl));
      } catch {
        cache.set(key, null);
      }
    }
    const found = cache.get(key);
    if (!found) continue;
    if (found.region) notice.region = found.region;
    if (found.place && !notice.lpa) notice.lpa = found.place;
  }
}

async function recordRun(admin: SupabaseClient, row: {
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

async function sendReminders(admin: SupabaseClient, today: string) {
  const { data, error } = await admin
    .from("radar_opportunities")
    .select("id, title, buyer, deadline, expected_award_date, owner_id, status")
    .not("owner_id", "is", null)
    .neq("status", "dismissed")
    .neq("status", "pushed_to_hubspot")
    .limit(500);
  if (error || !Array.isArray(data) || data.length === 0) return 0;
  const rows = data as {
    id: string;
    title: string;
    buyer: string;
    deadline: string | null;
    expected_award_date: string | null;
    owner_id: string;
    status: string;
  }[];
  const ids = rows.map((row) => row.id);
  const prior = await admin.from("radar_reminders").select("opportunity_id, kind").in("opportunity_id", ids);
  const already = new Map<string, ReminderKind[]>();
  for (const row of prior.data ?? []) {
    const record = row as { opportunity_id?: string; kind?: ReminderKind };
    if (!record.opportunity_id || !record.kind) continue;
    already.set(record.opportunity_id, [...(already.get(record.opportunity_id) ?? []), record.kind]);
  }
  let sent = 0;
  for (const row of rows) {
    const kinds = dueReminders({
      status: row.status,
      ownerId: row.owner_id,
      deadline: row.deadline,
      expectedAwardDate: row.expected_award_date,
      already: already.get(row.id) ?? [],
      today,
    });
    for (const kind of kinds) {
      const when = kind === "award" ? formatUkDate(row.expected_award_date) : formatUkDate(deadlineDay(row.deadline));
      const copy = reminderCopy(kind, row.title, row.buyer, when);
      const reserved = await admin.from("radar_reminders").insert({
        opportunity_id: row.id,
        kind,
        notified_user_id: row.owner_id,
      });
      if (reserved.error) continue;
      const note = await admin.from("notifications").insert({
        user_id: row.owner_id,
        title: copy.title,
        body: copy.body,
        kind: "radar",
        link: `/sales/radar?notice=${row.id}`,
      });
      if (note.error) {
        await admin.from("radar_reminders").delete().eq("opportunity_id", row.id).eq("kind", kind);
        continue;
      }
      sent += 1;
    }
  }
  return sent;
}

export async function runRadarRecompute(admin: SupabaseClient, limit = 80) {
  const config = await loadSettings(admin);
  return recomputeStoredOpportunities(admin, config, limit);
}

export async function runRadarIngest(admin: SupabaseClient, input: { now?: Date; lookbackDays?: number; fetchImpl?: typeof fetch } = {}) {
  const now = input.now ?? new Date();
  const window = ingestWindow(now, input.lookbackDays ?? 2);
  const fetchImpl = input.fetchImpl ?? fetch;
  const screening: ScreenTally = { screened: 0, rejected: 0, warning: null };
  const config = await loadSettings(admin);
  const started = now.toISOString();
  const empty = (): SourceResult => ({ ok: false, pages: 0, read: 0, truncated: false, error: "The feed failed." });
  const collected: Awaited<ReturnType<typeof readSource>>["notices"] = [];
  const sources: Record<RadarSource, SourceResult> = {
    "find-a-tender": empty(),
    "contracts-finder": empty(),
    planit: empty(),
  };
  const jobs: { source: "find-a-tender" | "contracts-finder"; from: string }[] = [
    { source: "find-a-tender", from: window.ftsFrom },
    { source: "contracts-finder", from: window.cfFrom },
  ];
  const results = await Promise.allSettled(jobs.map((job) => readSource(job.source, job.from, fetchImpl)));
  for (let index = 0; index < jobs.length; index += 1) {
    const source = jobs[index].source;
    const result = results[index];
    if (result.status === "fulfilled") {
      sources[source] = result.value.result;
      collected.push(...result.value.notices);
    }
  }
  let planitInserted = 0;
  let planitUpdated = 0;
  let planitSkipped = 0;
  let planitSliced = false;
  try {
    if (window.days > 14) {
      planitSliced = true;
      const start = planitResumeFrom(await lastPlanitWindowEnd(admin), now, window.days);
      const end = now.toISOString().slice(0, 10);
      let pages = 0;
      let read = 0;
      let truncated = false;
      let errorText: string | null = null;
      for (const slice of planitSlices(start, end)) {
        const sliceStarted = new Date().toISOString();
        try {
          const batch = await fetchPlanitNotices(slice.from, fetchImpl, 8, slice.to);
          await enrichRegions(batch.notices, fetchImpl);
          const sliceKnown = await existingKeys(admin, batch.notices);
          const slicePlan = planNoticeWrites({ notices: batch.notices, existingKeys: sliceKnown, config });
          await saveScreened(admin, slicePlan.writes, sliceKnown, screening);
          planitInserted += slicePlan.inserted;
          planitUpdated += slicePlan.updated;
          planitSkipped += slicePlan.skipped;
          pages += batch.pages;
          read += batch.read;
          truncated = truncated || batch.truncated;
          await recordRun(admin, {
            source: "planit",
            started: sliceStarted,
            read: batch.read,
            inserted: slicePlan.inserted,
            updated: slicePlan.updated,
            skipped: slicePlan.skipped,
            truncated: batch.truncated,
            error: null,
            windowStart: slice.from,
            windowEnd: slice.to,
          });
        } catch (error) {
          errorText = error instanceof Error ? error.message : "The planning feed failed.";
          await recordRun(admin, {
            source: "planit",
            started: sliceStarted,
            read: 0,
            inserted: 0,
            updated: 0,
            skipped: 0,
            truncated: false,
            error: errorText,
            windowStart: slice.from,
            windowEnd: null,
          });
          break;
        }
      }
      sources.planit = { ok: errorText == null, pages, read, truncated, error: errorText };
    } else {
      const planning = await fetchPlanitNotices(planitChangedFrom(await lastPlanitSuccess(admin), now, window.days), fetchImpl, 3);
      sources.planit = { ok: true, pages: planning.pages, read: planning.read, truncated: planning.truncated, error: null };
      collected.push(...planning.notices);
    }
  } catch (error) {
    sources.planit = { ...empty(), error: error instanceof Error ? error.message : "The planning feed failed." };
  }
  await enrichRegions(collected, fetchImpl);
  if (!sources["find-a-tender"].ok && !sources["contracts-finder"].ok && !sources.planit.ok) {
    throw new Error("The tender and planning feeds failed.");
  }
  const known = await existingKeys(admin, collected);
  const plan = planNoticeWrites({ notices: collected, existingKeys: known, config });
  await saveScreened(admin, plan.writes, known, screening);
  const reminders = await sendReminders(admin, londonDay(now));
  const tenderReminders = await sendTenderReminders(admin, londonDay(now));
  try {
    await recomputeStoredOpportunities(admin, config, 40);
  } catch {
    // The feed is already stored. A rescore batch can continue on the next run.
  }
  for (const source of ["find-a-tender", "contracts-finder", "planit"] as const) {
    const mine = plan.writes.filter((write) => write.source === source);
    const insertedForSource = mine.filter((write) => !known.has(noticeKey({ source: write.source, noticeId: write.notice_id }))).length;
    const skippedForSource = Math.max(0, collected.filter((notice) => notice.source === source).length - mine.length);
    if (source === "planit" && planitSliced) continue;
    const result = sources[source];
    try {
      await recordRun(admin, {
        source,
        started,
        read: result.read,
        inserted: insertedForSource,
        updated: mine.length - insertedForSource,
        skipped: skippedForSource,
        truncated: result.truncated,
        error: result.error,
      });
    } catch {
      // The feed write already succeeded. A missing run log must not fail the ingest.
    }
  }
  return {
    lookbackDays: window.days,
    findATender: sources["find-a-tender"],
    contractsFinder: sources["contracts-finder"],
    planit: sources.planit,
    inserted: plan.inserted + planitInserted,
    updated: plan.updated + planitUpdated,
    skipped: plan.skipped + planitSkipped,
    reminders,
    tenderReminders,
    screening,
  };
}
