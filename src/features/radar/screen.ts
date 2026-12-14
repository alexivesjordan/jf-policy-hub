import { noticeKey } from "@/features/radar/dedupe";
import { SCREEN_CATEGORIES, type ScreenCategory, type ScreenStatus } from "@/features/radar/screen-state";
import type { NoticeWrite } from "@/features/radar/plan";

export const DEFAULT_SCREEN_MODEL = "gpt-6-luna";
export const DEFAULT_SCREEN_CAP = 40;
export const DEFAULT_SCREEN_CONCURRENCY = 4;
export const SCREEN_URL = "https://api.openai.com/v1/chat/completions";

export const SCREEN_WARNINGS = {
  missingKey: "Radar screening skipped: OPENAI_API_KEY is not set.",
  auth: "Radar screening stopped: OpenAI rejected the API key.",
  quota: "Radar screening stopped: OpenAI quota is exhausted.",
  unread: "Radar screening left some notices unscreened. The model reply could not be used.",
  cap: "Radar screening capped this run. Further new notices stay not screened.",
  tests: "Radar screening skipped: tests do not call OpenAI.",
  failed: "Radar screening failed and was skipped.",
} as const;

const QUOTA_CODES = new Set(["insufficient_quota", "billing_not_active", "billing_hard_limit_reached"]);
const REASON_LIMIT = 180;
const TEXT_LIMIT = 3000;

const SYSTEM_PROMPT = [
  "You decide whether a UK public notice is a sales opportunity for Jordan Fitness.",
  "Jordan Fitness supplies, installs, services and maintains gym and studio equipment. It also supplies flooring and fit-out for commercial gyms, universities, schools, leisure centres, hotels, military sites, and NHS or staff gyms.",
  "relevant is true only when Jordan Fitness could realistically supply, install, service or fit out that equipment. That includes a new commercial gym, a leisure centre with a fitness suite, a school or university gym, a hotel gym, and a military or NHS staff gym.",
  "relevant is false for a domestic or garage gym, a gym that is closing or being converted into flats, houses or a dental practice, pool-only work, and cleaning, catering or other contracts that do not buy or maintain gym equipment.",
  "category is not_a_fit when relevant is false. Otherwise pick the closest category. reason is one short plain-English sentence.",
].join(" ");

const SCREEN_SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["relevant", "fit_score", "category", "reason"],
  properties: {
    relevant: { type: "boolean" },
    fit_score: { type: "integer" },
    category: { type: "string", enum: [...SCREEN_CATEGORIES] },
    reason: { type: "string" },
  },
} as const;

export type ScreenConfig = {
  key: string;
  model: string;
  cap: number;
  concurrency: number;
};

export type ScreenNotice = {
  id: string;
  title: string;
  buyer: string;
  description: string;
  cpvCodes: string[];
  valueAmount: number | null;
};

export type ScreenFields = {
  screen_status: Exclude<ScreenStatus, "not_screened">;
  screen_relevant: boolean;
  screen_fit_score: number;
  screen_category: ScreenCategory;
  screen_reason: string;
  screen_model: string;
  screened_at: string;
};

export type ScreenBatch = {
  fields: Map<string, ScreenFields>;
  warning: string | null;
  screened: number;
  rejected: number;
  skipped: number;
};

type Decision = {
  relevant: boolean;
  fitScore: number;
  category: ScreenCategory;
  reason: string;
};

function boundedInt(value: string | undefined, fallback: number, min: number, max: number) {
  const parsed = Number(value);
  if (!Number.isFinite(parsed)) return fallback;
  return Math.max(min, Math.min(max, Math.floor(parsed)));
}

export function screenConfig(env: Record<string, string | undefined> = process.env): ScreenConfig {
  return {
    key: env.OPENAI_API_KEY?.trim() ?? "",
    model: env.OPENAI_SCREEN_MODEL?.trim() || DEFAULT_SCREEN_MODEL,
    cap: boundedInt(env.OPENAI_SCREEN_CAP, DEFAULT_SCREEN_CAP, 1, 200),
    concurrency: boundedInt(env.OPENAI_SCREEN_CONCURRENCY, DEFAULT_SCREEN_CONCURRENCY, 1, 8),
  };
}

export function screenRequest(model: string, notice: ScreenNotice) {
  const body: Record<string, unknown> = {
    model,
    messages: [
      { role: "system", content: SYSTEM_PROMPT },
      { role: "user", content: noticeText(notice) },
    ],
    max_completion_tokens: 200,
    response_format: {
      type: "json_schema",
      json_schema: { name: "radar_screen", strict: true, schema: SCREEN_SCHEMA },
    },
  };
  if (/^gpt-[56]/.test(model)) body.reasoning_effort = "none";
  return body;
}

function noticeText(notice: ScreenNotice) {
  const value = notice.valueAmount == null || !Number.isFinite(notice.valueAmount) ? "unknown" : String(notice.valueAmount);
  const codes = notice.cpvCodes.filter(Boolean).slice(0, 12).join(", ") || "none";
  const text = `${notice.title}\n${notice.description}`.replace(/\s+/g, " ").trim().slice(0, TEXT_LIMIT);
  return [`Title: ${notice.title}`, `Buyer: ${notice.buyer}`, `Value GBP: ${value}`, `CPV: ${codes}`, "Text:", text].join("\n");
}

export function parseScreenContent(content: string): Decision | null {
  const trimmed = content.trim().slice(0, 2000);
  if (!trimmed) return null;
  const fenced = /^```(?:json)?\s*([\s\S]*?)\s*```$/i.exec(trimmed);
  let parsed: unknown;
  try {
    parsed = JSON.parse(fenced?.[1] ?? trimmed);
  } catch {
    return null;
  }
  if (!parsed || typeof parsed !== "object") return null;
  const record = parsed as { relevant?: unknown; fit_score?: unknown; category?: unknown; reason?: unknown };
  if (typeof record.relevant !== "boolean") return null;
  if (typeof record.category !== "string" || !SCREEN_CATEGORIES.includes(record.category as ScreenCategory)) return null;
  const score = typeof record.fit_score === "number" ? record.fit_score : Number(record.fit_score);
  if (!Number.isFinite(score)) return null;
  const reason = typeof record.reason === "string" ? record.reason.replace(/\s+/g, " ").trim().slice(0, REASON_LIMIT) : "";
  if (!reason) return null;
  return {
    relevant: record.relevant,
    fitScore: Math.max(0, Math.min(100, Math.round(score))),
    category: record.category as ScreenCategory,
    reason,
  };
}

export function decisionFields(decision: Decision, model: string, at: string): ScreenFields {
  const relevant = decision.relevant && decision.category !== "not_a_fit";
  return {
    screen_status: relevant ? "relevant" : "rejected",
    screen_relevant: relevant,
    screen_fit_score: decision.fitScore,
    screen_category: relevant ? decision.category : "not_a_fit",
    screen_reason: decision.reason,
    screen_model: model.slice(0, 80),
    screened_at: at,
  };
}

type CallResult =
  | { kind: "ok"; fields: ScreenFields }
  | { kind: "skip" }
  | { kind: "halt"; warning: string };

async function errorCode(response: Response) {
  try {
    const body = (await response.json()) as { error?: { code?: unknown; type?: unknown } };
    if (typeof body?.error?.code === "string" && body.error.code) return body.error.code;
    if (typeof body?.error?.type === "string") return body.error.type;
  } catch {
    // A non-JSON error body is classified from the status code alone.
  }
  return "";
}

async function classify(
  notice: ScreenNotice,
  config: ScreenConfig,
  fetchImpl: typeof fetch,
  sleep: (ms: number) => Promise<void>,
  at: string,
): Promise<CallResult> {
  const backoff = [400, 1200, 3600];
  for (let attempt = 0; attempt < 3; attempt += 1) {
    try {
      const response = await fetchImpl(SCREEN_URL, {
        method: "POST",
        headers: {
          authorization: `Bearer ${config.key}`,
          "content-type": "application/json",
        },
        body: JSON.stringify(screenRequest(config.model, notice)),
        signal: AbortSignal.timeout(12_000),
      });
      if (response.ok) {
        const body = (await response.json()) as { choices?: { message?: { content?: string | null } }[] };
        const content = body.choices?.[0]?.message?.content ?? "";
        const decision = parseScreenContent(content);
        if (!decision) return { kind: "skip" };
        return { kind: "ok", fields: decisionFields(decision, config.model, at) };
      }
      const code = await errorCode(response);
      if (QUOTA_CODES.has(code)) return { kind: "halt", warning: SCREEN_WARNINGS.quota };
      if (response.status === 401 || response.status === 403 || code === "invalid_api_key") {
        return { kind: "halt", warning: SCREEN_WARNINGS.auth };
      }
      const retry = response.status === 429 || response.status >= 500;
      if (!retry || attempt === 2) return { kind: "skip" };
      await sleep(backoff[attempt] ?? 3600);
    } catch {
      if (attempt === 2) return { kind: "skip" };
      await sleep(backoff[attempt] ?? 3600);
    }
  }
  return { kind: "skip" };
}

export async function screenNotices(
  notices: ScreenNotice[],
  options: {
    config?: ScreenConfig;
    fetchImpl?: typeof fetch;
    now?: Date;
    sleep?: (ms: number) => Promise<void>;
  } = {},
): Promise<ScreenBatch> {
  const config = options.config ?? screenConfig();
  const fields = new Map<string, ScreenFields>();
  const empty = (warning: string | null, skipped = notices.length): ScreenBatch => ({
    fields,
    warning,
    screened: 0,
    rejected: 0,
    skipped,
  });
  if (notices.length === 0) return empty(null, 0);
  if (!config.key) return empty(SCREEN_WARNINGS.missingKey);
  const resolvedFetch = options.fetchImpl ?? (process.env.VITEST ? undefined : globalThis.fetch);
  if (!resolvedFetch) return empty(SCREEN_WARNINGS.tests);
  const fetchImpl = resolvedFetch;
  const capped = notices.slice(0, config.cap);
  const overflow = notices.length - capped.length;
  const sleep = options.sleep ?? ((ms: number) => new Promise((resolve) => setTimeout(resolve, ms)));
  const at = (options.now ?? new Date()).toISOString();
  let cursor = 0;
  let stop: string | null = null;
  let unread = false;
  let screened = 0;
  let rejected = 0;

  async function take() {
    if (stop) return null;
    const index = cursor;
    cursor += 1;
    return capped[index] ?? null;
  }

  async function worker() {
    while (!stop) {
      const notice = await take();
      if (!notice) return;
      const result = await classify(notice, config, fetchImpl, sleep, at);
      if (result.kind === "halt") {
        stop = result.warning;
        return;
      }
      if (result.kind === "skip") {
        unread = true;
        continue;
      }
      fields.set(notice.id, result.fields);
      screened += 1;
      if (result.fields.screen_status === "rejected") rejected += 1;
    }
  }

  const workers = Math.min(config.concurrency, capped.length);
  await Promise.all(Array.from({ length: workers }, () => worker()));
  const warning = stop ?? (unread ? SCREEN_WARNINGS.unread : overflow > 0 ? SCREEN_WARNINGS.cap : null);
  return {
    fields,
    warning,
    screened,
    rejected,
    skipped: notices.length - screened,
  };
}

export async function screenNewWrites(input: {
  writes: NoticeWrite[];
  existingKeys: Set<string>;
  config?: ScreenConfig;
  fetchImpl?: typeof fetch;
  now?: Date;
  sleep?: (ms: number) => Promise<void>;
}) {
  const fresh = input.writes.filter((write) => !input.existingKeys.has(noticeKey({ source: write.source, noticeId: write.notice_id })));
  try {
    const batch = await screenNotices(
      fresh.map((write) => ({
        id: noticeKey({ source: write.source, noticeId: write.notice_id }),
        title: write.title,
        buyer: write.buyer,
        description: `${write.description}\n${write.scope_summary}`.trim(),
        cpvCodes: write.cpv_codes,
        valueAmount: write.value_amount,
      })),
      input,
    );
    return {
      writes: input.writes.map((write) => {
        const fields = batch.fields.get(noticeKey({ source: write.source, noticeId: write.notice_id }));
        return fields ? { ...write, ...fields } : write;
      }),
      warning: batch.warning,
      screened: batch.screened,
      rejected: batch.rejected,
      skipped: batch.skipped,
    };
  } catch {
    return {
      writes: input.writes,
      warning: SCREEN_WARNINGS.failed,
      screened: 0,
      rejected: 0,
      skipped: fresh.length,
    };
  }
}
