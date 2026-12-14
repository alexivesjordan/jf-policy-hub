import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";
import { configFromSettingsRow } from "@/features/radar/settings";
import { DEFAULT_LOOKBACK_DAYS, FEED_STAGES, FTS_MAX_PAGES, PAGE_CAP_ERROR, daySlices, fetchReleasePages, feedUrl, ingestWindow, parseReleases } from "@/features/radar/feed";
import { fetchPlanitNotices, planitChangedFrom, planitResumeFrom, planitSlices } from "@/features/radar/planit";
import { lookupPostcode } from "@/features/radar/region";
import { noticeKey } from "@/features/radar/dedupe";
import { planNoticeWrites } from "@/features/radar/plan";
import { DEFAULT_SCREEN_CAP, SCREEN_WARNINGS, screenConfig, screenNotices } from "@/features/radar/screen";
import { loadExistingNotices, recordRadarRun, saveNoticeWrites } from "@/features/radar/store";
import { recomputeStoredOpportunities } from "@/features/radar/recompute";
import { formatUkDate } from "@/features/radar/present";
import { deadlineDay, dueReminders, londonDay, reminderCopy } from "@/features/radar/reminders";
import { sendTenderReminders } from "@/features/tenders/dispatch";
import type { RadarSource, ReminderKind } from "@/features/radar/types";

type SourceResult = {
  ok: boolean;
  pages: number;
  read: number;
  truncated: boolean;
  error: string | null;
};

async function loadSettings(admin: SupabaseClient) {
  const { data } = await admin.from("radar_settings").select("keywords, cpv_codes, value_bands, exclusions").eq("id", true).maybeSingle();
  return configFromSettingsRow(data);
}

async function readContractsFinder(from: string, fetchImpl: typeof fetch): Promise<{ result: SourceResult; notices: ReturnType<typeof parseReleases>["notices"] }> {
  const notices: ReturnType<typeof parseReleases>["notices"] = [];
  let pages = 0;
  let read = 0;
  let truncated = false;
  const errors: string[] = [];
  const source = "contracts-finder" as const;
  for (const stage of FEED_STAGES) {
    try {
      const batch = await fetchReleasePages(source, feedUrl(source, from, { stage }), fetchImpl);
      pages += batch.pages;
      read += batch.releases.length;
      truncated = truncated || batch.truncated;
      notices.push(...parseReleases(source, batch.releases).notices);
    } catch (error) {
      errors.push(error instanceof Error ? error.message : "The tender feed failed.");
    }
  }
  if (truncated) errors.unshift("Contracts Finder stopped at the page cap.");
  return {
    result: {
      ok: errors.filter((item) => item !== "Contracts Finder stopped at the page cap.").length < FEED_STAGES.length,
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

async function enrichRegions(notices: { postcode: string | null; region: string | null; lpa: string | null }[], fetchImpl: typeof fetch) {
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

async function readFindATender(from: string, to: string, fetchImpl: typeof fetch): Promise<{ result: SourceResult; notices: ReturnType<typeof parseReleases>["notices"] }> {
  const notices: ReturnType<typeof parseReleases>["notices"] = [];
  let pages = 0;
  let read = 0;
  let truncated = false;
  const hardErrors: string[] = [];
  const slices = daySlices(from, to);
  for (const slice of slices) {
    try {
      const batch = await fetchReleasePages("find-a-tender", feedUrl("find-a-tender", slice.from, { to: slice.to }), fetchImpl, { maxPages: FTS_MAX_PAGES });
      pages += batch.pages;
      read += batch.releases.length;
      truncated = truncated || batch.truncated;
      notices.push(...parseReleases("find-a-tender", batch.releases).notices);
    } catch (error) {
      hardErrors.push(error instanceof Error ? error.message : "The tender feed failed.");
    }
  }
  const notes = [...(truncated ? [PAGE_CAP_ERROR] : []), ...hardErrors];
  return {
    result: {
      ok: slices.length === 0 || hardErrors.length < slices.length,
      pages,
      read,
      truncated,
      error: notes.length ? notes.join(" ") : null,
    },
    notices,
  };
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

export async function runRadarIngest(admin: SupabaseClient, input: { now?: Date; lookbackDays?: number; fetchImpl?: typeof fetch; part?: "all" | "tenders" | "planit" } = {}) {
  const part = input.part ?? "all";
  const tenders = part !== "planit";
  const planning = part !== "tenders";
  const now = input.now ?? new Date();
  const window = ingestWindow(now, input.lookbackDays ?? DEFAULT_LOOKBACK_DAYS);
  const fetchImpl = input.fetchImpl ?? fetch;
  const config = await loadSettings(admin);
  const started = now.toISOString();
  const idle = (): SourceResult => ({ ok: true, pages: 0, read: 0, truncated: false, error: null });
  const empty = (): SourceResult => ({ ok: false, pages: 0, read: 0, truncated: false, error: "The feed failed." });
  const collected: Awaited<ReturnType<typeof readFindATender>>["notices"] = [];
  const sources: Record<RadarSource, SourceResult> = {
    "find-a-tender": tenders ? empty() : idle(),
    "contracts-finder": tenders ? empty() : idle(),
    planit: planning ? empty() : idle(),
  };
  if (tenders) {
    const results = await Promise.allSettled([
      readFindATender(window.ftsFrom, window.ftsTo, fetchImpl),
      readContractsFinder(window.cfFrom, fetchImpl),
    ]);
    const names = ["find-a-tender", "contracts-finder"] as const;
    for (let index = 0; index < names.length; index += 1) {
      const result = results[index];
      if (result.status === "fulfilled") {
        sources[names[index]] = result.value.result;
        collected.push(...result.value.notices);
      }
    }
  }
  let planitInserted = 0;
  let planitUpdated = 0;
  let planitSkipped = 0;
  let planitSliced = false;
  if (planning) try {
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
          const sliceKnown = await loadExistingNotices(admin, batch.notices);
          const slicePlan = planNoticeWrites({ notices: batch.notices, existingKeys: sliceKnown.keys, existingOcids: sliceKnown.ocids, config, now });
          await saveNoticeWrites(admin, slicePlan.writes);
          planitInserted += slicePlan.inserted;
          planitUpdated += slicePlan.updated;
          planitSkipped += slicePlan.skipped;
          pages += batch.pages;
          read += batch.read;
          truncated = truncated || batch.truncated;
          await recordRadarRun(admin, {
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
          await recordRadarRun(admin, {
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
      sources.planit = { ok: errorText == null, pages, read, truncated, error: errorText ?? (truncated ? "PlanIt stopped at the page cap." : null) };
    } else {
      const planningFeed = await fetchPlanitNotices(planitChangedFrom(await lastPlanitSuccess(admin), now, window.days), fetchImpl, 3);
      sources.planit = {
        ok: true,
        pages: planningFeed.pages,
        read: planningFeed.read,
        truncated: planningFeed.truncated,
        error: planningFeed.truncated ? "PlanIt stopped at the page cap." : null,
      };
      collected.push(...planningFeed.notices);
    }
  } catch (error) {
    sources.planit = { ...empty(), error: error instanceof Error ? error.message : "The planning feed failed." };
  }
  await enrichRegions(collected, fetchImpl);
  const ranOk = (tenders && (sources["find-a-tender"].ok || sources["contracts-finder"].ok)) || (planning && sources.planit.ok);
  if (!ranOk) throw new Error("The tender and planning feeds failed.");
  const known = await loadExistingNotices(admin, collected);
  const plan = planNoticeWrites({ notices: collected, existingKeys: known.keys, existingOcids: known.ocids, config, now });
  await saveNoticeWrites(admin, plan.writes);
  const reminders = tenders ? await sendReminders(admin, londonDay(now)) : 0;
  const tenderReminders = tenders ? await sendTenderReminders(admin, londonDay(now)) : 0;
  if (tenders) {
    try {
      await recomputeStoredOpportunities(admin, config, 40);
    } catch {
      // The feed is already stored. A rescore batch can continue on the next run.
    }
  }
  for (const source of ["find-a-tender", "contracts-finder", "planit"] as const) {
    if ((source === "planit" && !planning) || (source !== "planit" && !tenders)) continue;
    const mine = plan.writes.filter((write) => write.source === source);
    const insertedForSource = mine.filter((write) => !known.keys.has(noticeKey({ source: write.source, noticeId: write.notice_id }))).length;
    const skippedForSource = Math.max(0, collected.filter((notice) => notice.source === source).length - mine.length);
    if (source === "planit" && planitSliced) continue;
    const result = sources[source];
    try {
      await recordRadarRun(admin, {
        source,
        started,
        read: result.read,
        inserted: insertedForSource,
        updated: mine.length - insertedForSource,
        skipped: skippedForSource,
        truncated: result.truncated,
        error: result.error,
        windowStart: source === "find-a-tender" ? window.ftsFrom.slice(0, 10) : null,
        windowEnd: source === "find-a-tender" ? window.ftsTo.slice(0, 10) : null,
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
  };
}

const SCREEN_BUDGET_MS = 240_000;

export async function runRadarScreen(admin: SupabaseClient, input: { budgetMs?: number } = {}) {
  const config = screenConfig();
  if (!config.key) return { screened: 0, rejected: 0, batches: 0, done: true, warning: SCREEN_WARNINGS.missingKey };
  const budget = input.budgetMs ?? SCREEN_BUDGET_MS;
  const started = Date.now();
  const cap = Math.min(DEFAULT_SCREEN_CAP, config.cap);
  let screened = 0;
  let rejected = 0;
  let batches = 0;
  let warning: string | null = null;
  let done = false;
  while (Date.now() - started < budget) {
    const loaded = await admin
      .from("radar_opportunities")
      .select("id, title, buyer, description, scope_summary, cpv_codes, value_amount")
      .eq("screen_status", "not_screened")
      .order("discovered_at", { ascending: false })
      .limit(cap);
    if (loaded.error || !Array.isArray(loaded.data)) {
      return { screened, rejected, batches, done: false, warning: "Could not read notices to screen." };
    }
    const notices = loaded.data.flatMap((row) => {
      const record = row as {
        id?: string;
        title?: string | null;
        buyer?: string | null;
        description?: string | null;
        scope_summary?: string | null;
        cpv_codes?: string[] | null;
        value_amount?: number | null;
      };
      if (!record.id) return [];
      return [{
        id: record.id,
        title: record.title ?? "",
        buyer: record.buyer ?? "",
        description: `${record.description ?? ""}\n${record.scope_summary ?? ""}`.trim(),
        cpvCodes: Array.isArray(record.cpv_codes) ? record.cpv_codes : [],
        valueAmount: record.value_amount == null ? null : Number(record.value_amount),
      }];
    });
    if (notices.length === 0) return { screened, rejected, batches, done: true, warning };
    const batch = await screenNotices(notices, { config: { ...config, cap } });
    batches += 1;
    for (const [id, fields] of batch.fields) {
      await admin.from("radar_opportunities").update(fields).eq("id", id).eq("screen_status", "not_screened");
    }
    screened += batch.screened;
    rejected += batch.rejected;
    if (batch.warning) warning = batch.warning;
    if (batch.screened === 0 || notices.length < cap) {
      done = batch.screened > 0 && notices.length < cap;
      break;
    }
  }
  return { screened, rejected, batches, done, warning: warning ?? (done ? null : "Screening stopped at the time budget.") };
}
