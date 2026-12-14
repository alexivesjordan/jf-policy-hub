/**
 * Resumable Find a Tender backfill from 1 Nov 2026.
 *
 * Dry-run unless --apply is passed. Refuses production. Choose the environment
 * explicitly; only --env test is accepted.
 *
 *   NEXT_PUBLIC_SUPABASE_URL=... SUPABASE_SERVICE_ROLE_KEY=... npm run backfill:find-a-tender -- --env test
 *   NEXT_PUBLIC_SUPABASE_URL=... SUPABASE_SERVICE_ROLE_KEY=... npm run backfill:find-a-tender -- --env test --apply
 */
import { createClient } from "@supabase/supabase-js";
import { noticeKey } from "../src/features/radar/dedupe";
import { daySlices, fetchReleasePages, feedUrl, FTS_MAX_PAGES, PAGE_CAP_ERROR, parseReleases } from "../src/features/radar/feed";
import { planNoticeWrites } from "../src/features/radar/plan";
import { assertTestSupabaseUrl, PROD_SUPABASE_REF } from "../src/features/radar/screen-target";
import { configFromSettingsRow } from "../src/features/radar/settings";
import { loadExistingNotices, recordRadarRun, saveNoticeWrites } from "../src/features/radar/store";

const BACKFILL_SOURCE = "find-a-tender-backfill";
const BACKFILL_FROM = "2026-11-01T00:00:00";
const STROUD_NOTICE = "114677-2026";

function arg(name: string) {
  const index = process.argv.indexOf(name);
  return index >= 0 ? process.argv[index + 1] ?? "" : "";
}

const apply = process.argv.includes("--apply");
const envName = arg("--env");
const fromArg = arg("--from") || BACKFILL_FROM;
const toArg = arg("--to");

if (envName !== "test") {
  console.error("Pass --env test. This backfill does not run against production.");
  process.exit(1);
}

const url = process.env.NEXT_PUBLIC_SUPABASE_URL ?? "";
const key = process.env.SUPABASE_SERVICE_ROLE_KEY ?? "";

if (url.includes(PROD_SUPABASE_REF)) {
  console.error("Refusing production Supabase.");
  process.exit(1);
}

try {
  assertTestSupabaseUrl(url);
} catch (error) {
  console.error(error instanceof Error ? error.message : "Refusing this Supabase project.");
  process.exit(1);
}

if (!key) {
  console.error("Set SUPABASE_SERVICE_ROLE_KEY.");
  process.exit(1);
}

const to = toArg || new Date().toISOString().slice(0, 19);
const slices = daySlices(fromArg, to);
if (slices.length === 0) {
  console.error("The backfill window is empty.");
  process.exit(1);
}

const admin = createClient(url, key, { auth: { autoRefreshToken: false, persistSession: false } });

const counted = await admin.from("radar_opportunities").select("id", { count: "exact", head: true }).eq("source", "find-a-tender");
if (counted.error) {
  console.error("Could not count tenders.");
  process.exit(1);
}
console.log(`Find a Tender rows before: ${counted.count ?? 0}`);

const done = await admin
  .from("radar_runs")
  .select("window_start")
  .eq("source", BACKFILL_SOURCE)
  .not("window_end", "is", null);
if (done.error) {
  console.error("Could not read backfill progress.");
  process.exit(1);
}
const finished = new Set((done.data ?? []).map((row) => String((row as { window_start?: string }).window_start ?? "").slice(0, 10)));
const pending = slices.filter((slice) => !finished.has(slice.from.slice(0, 10)));
console.log(`Days ${slices.length}. Already recorded ${slices.length - pending.length}. Remaining ${pending.length}.`);

if (!apply) {
  console.log(pending.slice(0, 8).map((slice) => `${slice.from} to ${slice.to}`).join("\n") || "Nothing remaining.");
  console.log("Dry run. Pass --apply to fetch and store.");
  process.exit(0);
}

const settings = await admin.from("radar_settings").select("keywords, cpv_codes, value_bands, exclusions").eq("id", true).maybeSingle();
if (settings.error) {
  console.error("Could not read radar settings.");
  process.exit(1);
}
const config = configFromSettingsRow(settings.data);
let stroud = false;
let inserted = 0;
let updated = 0;

for (const slice of pending) {
  const started = new Date().toISOString();
  try {
    const batch = await fetchReleasePages(
      "find-a-tender",
      feedUrl("find-a-tender", slice.from, { to: slice.to }),
      fetch,
      { maxPages: FTS_MAX_PAGES },
    );
    const parsed = parseReleases("find-a-tender", batch.releases);
    if (parsed.notices.some((notice) => notice.noticeId === STROUD_NOTICE)) stroud = true;
    const existing = await loadExistingNotices(admin, parsed.notices);
    const plan = planNoticeWrites({
      notices: parsed.notices,
      existingKeys: existing.keys,
      existingOcids: existing.ocids,
      config,
      now: new Date(),
    });
    await saveNoticeWrites(admin, plan.writes);
    inserted += plan.inserted;
    updated += plan.updated;
    await recordRadarRun(admin, {
      source: BACKFILL_SOURCE,
      started,
      read: batch.releases.length,
      inserted: plan.inserted,
      updated: plan.updated,
      skipped: plan.skipped,
      truncated: batch.truncated,
      error: batch.truncated ? PAGE_CAP_ERROR : null,
      windowStart: slice.from.slice(0, 10),
      windowEnd: slice.to.slice(0, 10),
    });
    console.log(`${slice.from.slice(0, 10)} read ${batch.releases.length} inserted ${plan.inserted} updated ${plan.updated}${batch.truncated ? " truncated" : ""}`);
  } catch (error) {
    const message = error instanceof Error ? error.message : "The tender feed failed.";
    await recordRadarRun(admin, {
      source: BACKFILL_SOURCE,
      started,
      read: 0,
      inserted: 0,
      updated: 0,
      skipped: 0,
      truncated: false,
      error: message,
      windowStart: slice.from.slice(0, 10),
      windowEnd: null,
    });
    console.error(`${slice.from.slice(0, 10)} failed: ${message}`);
    process.exit(1);
  }
}

const after = await admin.from("radar_opportunities").select("id", { count: "exact", head: true }).eq("source", "find-a-tender");
const stored = await admin
  .from("radar_opportunities")
  .select("notice_id, url")
  .eq("source", "find-a-tender")
  .or(`notice_id.eq.${STROUD_NOTICE},url.ilike.%${STROUD_NOTICE}%`)
  .limit(1);
const storedRow = (stored.data ?? [])[0] as { notice_id?: string; url?: string } | undefined;
if (storedRow?.notice_id) stroud = true;
console.log(`Find a Tender rows after: ${after.count ?? 0}`);
console.log(`Inserted ${inserted}. Updated ${updated}.`);
console.log(`Stroud ${STROUD_NOTICE}: ${stroud ? `stored as ${storedRow?.notice_id ?? "a fetched notice"}` : "not found"}`);
process.exit(after.error || stored.error ? 1 : 0);
