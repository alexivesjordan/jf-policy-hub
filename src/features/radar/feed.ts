import { fromOcdsRelease, releaseKept } from "@/features/radar/parse";
import type { ParsedNotice } from "@/features/radar/types";

type TenderSource = "find-a-tender" | "contracts-finder";

const SEARCH: Record<TenderSource, { host: string; path: string }> = {
  "find-a-tender": { host: "www.find-tender.service.gov.uk", path: "/api/1.0/ocdsReleasePackages" },
  "contracts-finder": { host: "www.contractsfinder.service.gov.uk", path: "/Published/Notices/OCDS/Search" },
};

export const RADAR_PAGE_LIMIT = 100;
export const RADAR_MAX_PAGES = 8;
export const FTS_MAX_PAGES = 12;
export const FEED_PAGE_GAP_MS = 1_000;
export const FEED_MAX_RETRIES = 2;
export const FEED_RETRY_CAP_MS = 30_000;
export const DEFAULT_LOOKBACK_DAYS = 3;
export const PAGE_CAP_ERROR = "Find a Tender stopped at the page cap.";

export const FEED_STAGES = ["tender", "planning", "award"] as const;
export type FeedStage = (typeof FEED_STAGES)[number];

export function assertOfficialFeedUrl(source: TenderSource, raw: string) {
  const url = new URL(raw);
  const allowed = SEARCH[source];
  if (url.protocol !== "https:" || url.username || url.password || url.hostname !== allowed.host || url.pathname !== allowed.path) {
    throw new Error("The tender feed URL is not a permitted official endpoint.");
  }
  return url.toString();
}

export function feedUrl(source: TenderSource, from: string, options: { stage?: FeedStage; to?: string } = {}) {
  const base = SEARCH[source];
  const url = new URL(`https://${base.host}${base.path}`);
  url.searchParams.set("limit", String(RADAR_PAGE_LIMIT));
  if (source === "find-a-tender") {
    url.searchParams.set("updatedFrom", from);
    if (options.to) url.searchParams.set("updatedTo", options.to);
  } else {
    url.searchParams.set("stages", options.stage ?? "tender");
    url.searchParams.set("publishedFrom", from);
  }
  return assertOfficialFeedUrl(source, url.toString());
}

export function ingestWindow(now: Date, lookbackDays: number) {
  const requested = Math.floor(lookbackDays);
  const days = Math.min(180, Math.max(1, requested || DEFAULT_LOOKBACK_DAYS));
  const from = new Date(now.getTime() - days * 86_400_000);
  return {
    days,
    ftsFrom: stamp(from),
    ftsTo: stamp(now),
    cfFrom: from.toISOString().slice(0, 10),
  };
}

/** Inclusive start, exclusive end, split into one-day windows. */
export function daySlices(fromIso: string, toIso: string) {
  const start = parseStamp(fromIso);
  const end = parseStamp(toIso);
  const slices: { from: string; to: string }[] = [];
  if (!start || !end || start >= end) return slices;
  let cursor = start;
  while (cursor < end) {
    const next = new Date(cursor.getTime() + 86_400_000);
    const sliceEnd = next < end ? next : end;
    slices.push({ from: stamp(cursor), to: stamp(sliceEnd) });
    cursor = sliceEnd;
  }
  return slices;
}

export function feedRetryDelayMs(retryAfter: string | null, nowMs: number) {
  const header = retryAfter?.trim() ?? "";
  let delay = FEED_PAGE_GAP_MS;
  if (/^\d+$/.test(header)) delay = Number(header) * 1_000;
  else if (header) {
    const when = Date.parse(header);
    if (Number.isFinite(when)) delay = when - nowMs;
  }
  if (!Number.isFinite(delay) || delay < FEED_PAGE_GAP_MS) delay = FEED_PAGE_GAP_MS;
  return Math.min(Math.ceil(delay), FEED_RETRY_CAP_MS);
}

function stamp(date: Date) {
  return date.toISOString().slice(0, 19);
}

function parseStamp(value: string) {
  const match = /^(\d{4}-\d{2}-\d{2})(?:T(\d{2}:\d{2}:\d{2}))?/.exec(value.trim());
  if (!match) return null;
  const date = new Date(`${match[1]}T${match[2] ?? "00:00:00"}Z`);
  return Number.isFinite(date.valueOf()) ? date : null;
}

function nextLink(source: TenderSource, root: unknown) {
  const links = root && typeof root === "object" && !Array.isArray(root) ? (root as { links?: { next?: unknown } }).links : null;
  if (!links || typeof links.next !== "string" || !links.next) return null;
  try {
    return assertOfficialFeedUrl(source, links.next);
  } catch {
    return null;
  }
}

const defaultSleep = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));

export async function fetchReleasePages(
  source: TenderSource,
  startUrl: string,
  fetchImpl: typeof fetch = fetch,
  options: {
    maxPages?: number;
    sleep?: (ms: number) => Promise<void>;
    now?: () => number;
    gapMs?: number;
  } = {},
) {
  const releases: unknown[] = [];
  const seen = new Set<string>();
  let url: string | null = assertOfficialFeedUrl(source, startUrl);
  let pages = 0;
  let truncated = false;
  const maxPages = options.maxPages ?? RADAR_MAX_PAGES;
  const sleep = options.sleep ?? defaultSleep;
  const gapMs = options.gapMs ?? FEED_PAGE_GAP_MS;
  const now = options.now ?? Date.now;
  while (url && pages < maxPages) {
    if (seen.has(url)) break;
    seen.add(url);
    if (pages > 0 && gapMs > 0) await sleep(gapMs);
    const response = await fetchWithRetry(url, fetchImpl, sleep, now);
    const type = response.headers.get("content-type") ?? "";
    if (!type.includes("json")) throw new Error("Public tender feed did not return JSON.");
    const text = await response.text();
    if (text.length > 5_000_000) throw new Error("Feed response exceeds the bounded ingestion size.");
    const root = JSON.parse(text) as unknown;
    if (!root || typeof root !== "object" || Array.isArray(root) || !Array.isArray((root as { releases?: unknown }).releases)) {
      throw new Error("OCDS release package does not contain releases.");
    }
    releases.push(...(root as { releases: unknown[] }).releases);
    pages += 1;
    const next = nextLink(source, root);
    if (next && pages >= maxPages) truncated = true;
    url = pages >= maxPages ? null : next;
  }
  return { releases, pages, truncated };
}

async function fetchWithRetry(
  url: string,
  fetchImpl: typeof fetch,
  sleep: (ms: number) => Promise<void>,
  now: () => number,
) {
  let response: Response | null = null;
  for (let attempt = 0; attempt <= FEED_MAX_RETRIES; attempt += 1) {
    response = await fetchImpl(url, {
      method: "GET",
      redirect: "error",
      headers: { Accept: "application/json", "User-Agent": "JordanPulseRadar/1.0" },
      signal: AbortSignal.timeout(20_000),
      cache: "no-store",
    });
    if (response.status !== 429) break;
    if (attempt === FEED_MAX_RETRIES) break;
    await sleep(feedRetryDelayMs(response.headers.get("retry-after"), now()));
  }
  if (!response || !response.ok) throw new Error(`Public tender feed returned HTTP ${response?.status ?? "error"}`);
  return response;
}

export function parseReleases(source: TenderSource, releases: unknown[]) {
  const notices: ParsedNotice[] = [];
  let unrecognised = 0;
  let dropped = 0;
  for (const release of releases) {
    if (!releaseKept(release)) {
      dropped += 1;
      continue;
    }
    const notice = fromOcdsRelease(source, release);
    if (!notice) {
      unrecognised += 1;
      continue;
    }
    notices.push(notice);
  }
  return { notices, unrecognised, dropped };
}
