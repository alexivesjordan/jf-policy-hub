import { estimatedValue, facilityTypes, publicPartyName, publishedEmail, publishedPhone, scopeSummary, ukPostcode } from "@/features/radar/extract";
import { exclusionReason } from "@/features/radar/scoring";
import type { ParsedNotice } from "@/features/radar/types";

const SEARCH = "https://www.planit.org.uk/api/applics/json";
const MAX_PAGES = 3;
const PAGE_SIZE = 50;
export const PLANIT_SLICE_DAYS = 7;
export const PLANIT_GAP_MS = 2_000;
export const PLANIT_TIMEOUT_MS = 45_000;
const PLANIT_MAX_ATTEMPTS = 6;
const PLANIT_MAX_DELAY_MS = 6 * 60 * 60 * 1_000;

export const PLANIT_SEARCHES = [
  'gym or "fitness centre" or "fitness center" or "health club" or "fitness studio" or hyrox or crossfit or padel or "boxing gym" or boxing or climbing or bouldering or pilates',
  '"leisure centre" or "leisure center" or "sports centre" or "sports center" or "sports hall" or "leisure facility" or "sports facility" or "class e(d)" or "class 11" or "class d2" or "assembly and leisure" or "change of use" or "strength and conditioning" or "functional fitness"',
  '"student accommodation" or pbsa or "care home" or "fitness suite"',
] as const;

export function planitChangedFrom(lastSuccess: Date | null, now: Date, lookbackDays: number) {
  if (lookbackDays > 14) {
    return new Date(now.getTime() - lookbackDays * 86_400_000).toISOString().slice(0, 10);
  }
  const base = lastSuccess ?? new Date(now.getTime() - 2 * 86_400_000);
  return new Date(base.getTime() - 86_400_000).toISOString().slice(0, 10);
}

export function addUtcDays(iso: string, days: number) {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
  if (!match) throw new Error("Choose a date.");
  const date = new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3])));
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

export function planitSlices(from: string, to: string, sliceDays = PLANIT_SLICE_DAYS) {
  const slices: { from: string; to: string }[] = [];
  let cursor = from;
  const step = Math.max(1, Math.floor(sliceDays));
  while (cursor < to) {
    const next = addUtcDays(cursor, step);
    const end = next < to ? next : to;
    slices.push({ from: cursor, to: end });
    cursor = end;
  }
  return slices;
}

export function planitResumeFrom(lastWindowEnd: string | null, now: Date, lookbackDays: number) {
  const lookbackStart = new Date(now.getTime() - Math.max(1, lookbackDays) * 86_400_000).toISOString().slice(0, 10);
  if (!lastWindowEnd || !/^\d{4}-\d{2}-\d{2}$/.test(lastWindowEnd)) return lookbackStart;
  return lastWindowEnd > lookbackStart ? lastWindowEnd : lookbackStart;
}

export function planitRetryDelayMs(status: number, retryAfter: string | null, attempt: number, nowMs: number) {
  if (status !== 429) return null;
  const header = retryAfter?.trim() ?? "";
  let delay = PLANIT_GAP_MS * 2 ** Math.max(0, attempt);
  if (/^\d+$/.test(header)) delay = Number(header) * 1_000;
  else if (header) {
    const when = Date.parse(header);
    if (Number.isFinite(when)) delay = when - nowMs;
  }
  if (!Number.isFinite(delay) || delay < PLANIT_GAP_MS) delay = PLANIT_GAP_MS;
  return Math.min(Math.ceil(delay), PLANIT_MAX_DELAY_MS);
}

export function planitSearchUrl(changedFrom: string, page: number, search: string = PLANIT_SEARCHES[0], changedTo?: string) {
  const url = new URL(SEARCH);
  url.searchParams.set("search", search);
  url.searchParams.set("different_start", changedFrom);
  if (changedTo) url.searchParams.set("different_end", changedTo);
  url.searchParams.set("pg_sz", String(PAGE_SIZE));
  url.searchParams.set("page", String(page));
  url.searchParams.set("compress", "on");
  return assertPlanitUrl(url.toString());
}

export function planitDropReason(raw: unknown) {
  const row = asRecord(raw);
  const other = asRecord(row.other_fields);
  const appType = text(other.application_type, 160) || text(row.app_type, 160);
  const appSize = text(row.app_size, 40);
  const appState = text(row.app_state, 40);
  const description = `${text(row.description, 4_000)} ${appType}`;
  if (/householder/i.test(appType) || /householder/i.test(appState)) return "householder";
  if (/non-material|^\s*nma\b/i.test(appType)) return "nma";
  if (/advert/i.test(appType)) return "advert";
  if (/\btree/i.test(appType)) return "trees";
  if (/listed building/i.test(appType) && !/change of use|gym|fitness|padel|class e|class 11/i.test(description)) return "listed building";
  if (/discharge of condition/i.test(appType)) return "discharge";
  if (/refus|withdrawn|invalid/i.test(appState)) return "closed";
  if (/^small$/i.test(appSize) && !/change of use|class e|class 11|gym|fitness|padel|hyrox|leisure|sports/i.test(description)) return "small";
  return exclusionReason(description);
}

function planningProjectStatus(appState: string) {
  if (/permit|conditions|grant/i.test(appState)) return "planning_granted";
  return "planning_submitted";
}

export function assertPlanitUrl(raw: string) {
  const url = new URL(raw);
  if (url.protocol !== "https:" || url.username || url.password || url.hostname !== "www.planit.org.uk" || url.pathname !== "/api/applics/json") {
    throw new Error("The planning feed URL is not a permitted PlanIt endpoint.");
  }
  return url.toString();
}

function asRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value) ? (value as Record<string, unknown>) : {};
}

function text(value: unknown, max: number) {
  return typeof value === "string" ? value.trim().slice(0, max) : "";
}

function httpsUrl(value: unknown) {
  const raw = text(value, 500);
  if (!raw.startsWith("https://")) return null;
  try {
    const url = new URL(raw);
    if (url.username || url.password) return null;
    return url.toString();
  } catch {
    return null;
  }
}

export function fromPlanitRecord(raw: unknown): ParsedNotice | null {
  const row = asRecord(raw);
  const noticeId = text(row.name, 180) || text(row.uid, 180);
  if (!noticeId || planitDropReason(raw)) return null;
  const other = asRecord(row.other_fields);
  const description = [text(other.application_type, 160), text(row.description, 4_000)].filter(Boolean).join(". ").slice(0, 4_000);
  const address = text(row.address, 300);
  const title = description.slice(0, 300) || noticeId;
  const applicant = publicPartyName(text(other.applicant_company, 200) || text(other.applicant_name, 200));
  const agent = publicPartyName(text(other.agent_company, 200) || text(other.agent_name, 200));
  const blob = `${description}\n${address}\n${text(other.agent_address, 300)}`;
  const value = estimatedValue(description);
  const url = httpsUrl(row.url) ?? httpsUrl(row.link) ?? `https://www.planit.org.uk/planapplic/${encodeURIComponent(noticeId)}/`;
  return {
    source: "planit",
    noticeId,
    ocid: null,
    title,
    description,
    buyer: applicant || text(row.area_name, 200) || "Not published",
    valueAmount: value,
    valueCurrency: value != null ? "GBP" : null,
    deadline: null,
    expectedAwardDate: null,
    cpvCodes: [],
    region: text(row.area_name, 120) || null,
    url,
    publishedAt: text(row.decided_date, 10) ? `${text(row.decided_date, 10)}T00:00:00.000Z` : null,
    tags: ["planning"],
    raw,
    opportunityType: "planning",
    decisionStatus: text(row.app_state, 40) || null,
    decisionDate: /^\d{4}-\d{2}-\d{2}$/.test(text(row.decided_date, 10)) ? text(row.decided_date, 10) : null,
    lpa: text(row.area_name, 200) || null,
    siteAddress: address || null,
    postcode: text(row.postcode, 12) || ukPostcode(address),
    applicant,
    agent,
    scopeSummary: scopeSummary(description),
    facilityTypes: facilityTypes(`${title}\n${description}`),
    contactName: agent,
    contactEmail: publishedEmail(blob),
    contactPhone: text(other.agent_tel, 40) || publishedPhone(blob),
    projectStatus: planningProjectStatus(text(row.app_state, 40)),
  };
}

export type PlanitPace = { lastAt: number };

export type PlanitFetchOptions = {
  pause?: (ms: number) => Promise<void>;
  gapMs?: number;
  timeoutMs?: number;
  now?: () => number;
  pace?: PlanitPace;
};

async function pauseFor(ms: number, pause?: (ms: number) => Promise<void>) {
  if (ms <= 0) return;
  if (pause) {
    await pause(ms);
    return;
  }
  await new Promise((resolve) => setTimeout(resolve, ms));
}

async function planitGet(url: string, fetchImpl: typeof fetch, options: PlanitFetchOptions) {
  const pace = options.pace ?? { lastAt: 0 };
  const gap = options.gapMs ?? PLANIT_GAP_MS;
  const timeoutMs = options.timeoutMs ?? PLANIT_TIMEOUT_MS;
  const now = options.now ?? Date.now;
  for (let attempt = 0; attempt < PLANIT_MAX_ATTEMPTS; attempt += 1) {
    const gapWait = Math.max(0, gap - (now() - pace.lastAt));
    await pauseFor(gapWait, options.pause);
    pace.lastAt = now();
    let response: Response;
    try {
      response = await fetchImpl(url, {
        method: "GET",
        redirect: "error",
        headers: { Accept: "application/json", "User-Agent": "JordanPulseRadar/1.0" },
        signal: AbortSignal.timeout(timeoutMs),
        cache: "no-store",
      });
    } catch (error) {
      if (attempt === PLANIT_MAX_ATTEMPTS - 1) throw error;
      await pauseFor(planitRetryDelayMs(429, null, attempt, now()) ?? gap, options.pause);
      continue;
    }
    if (response.status !== 429) return response;
    const delay = planitRetryDelayMs(429, response.headers.get("retry-after"), attempt, now()) ?? gap;
    await pauseFor(delay, options.pause);
  }
  throw new Error("Planning feed kept returning HTTP 429.");
}

export async function fetchPlanitBackfill(now: Date, lookbackDays: number, fetchImpl: typeof fetch = fetch, resumeFrom?: string | null) {
  const end = now.toISOString().slice(0, 10);
  const start = planitResumeFrom(resumeFrom ?? null, now, lookbackDays);
  let pages = 0;
  let read = 0;
  let truncated = false;
  const notices: ParsedNotice[] = [];
  const seen = new Set<string>();
  const pace: PlanitPace = { lastAt: 0 };
  for (const slice of planitSlices(start, end)) {
    const batch = await fetchPlanitNotices(slice.from, fetchImpl, 8, slice.to, { pace });
    pages += batch.pages;
    read += batch.read;
    truncated = truncated || batch.truncated;
    for (const notice of batch.notices) {
      if (seen.has(notice.noticeId)) continue;
      seen.add(notice.noticeId);
      notices.push(notice);
    }
  }
  return { notices, pages, read, truncated };
}

export async function fetchPlanitNotices(
  changedFrom: string,
  fetchImpl: typeof fetch = fetch,
  maxPages = MAX_PAGES,
  changedTo?: string,
  options: PlanitFetchOptions = {},
) {
  const notices: ParsedNotice[] = [];
  const seen = new Set<string>();
  let pages = 0;
  let read = 0;
  let truncated = false;
  const pace = options.pace ?? { lastAt: 0 };
  for (const search of PLANIT_SEARCHES) {
    for (let page = 1; page <= maxPages; page += 1) {
      const response = await planitGet(planitSearchUrl(changedFrom, page, search, changedTo), fetchImpl, { ...options, pace });
      if (!response.ok) throw new Error(`Planning feed returned HTTP ${response.status}`);
      const type = response.headers.get("content-type") ?? "";
      if (!type.includes("json")) throw new Error("Planning feed did not return JSON.");
      const body = await response.text();
      if (body.length > 1_000_000) throw new Error("Planning feed response exceeds the bounded ingestion size.");
      const root = JSON.parse(body) as { records?: unknown; total?: unknown };
      if (!Array.isArray(root.records)) throw new Error("Planning feed did not return records.");
      pages += 1;
      read += root.records.length;
      for (const record of root.records) {
        const notice = fromPlanitRecord(record);
        if (notice && !seen.has(notice.noticeId)) {
          seen.add(notice.noticeId);
          notices.push(notice);
        }
      }
      const total = typeof root.total === "number" ? root.total : root.records.length;
      if (root.records.length < PAGE_SIZE || page * PAGE_SIZE >= total) break;
      if (page === maxPages) truncated = true;
    }
  }
  return { notices, pages, read, truncated };
}
