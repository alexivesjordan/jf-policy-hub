import { describe, expect, it, vi } from "vitest";
import { planNoticeWrites, type NoticeWrite } from "@/features/radar/plan";
import { DEFAULT_RADAR_SETTINGS } from "@/features/radar/defaults";
import type { ParsedNotice } from "@/features/radar/types";
import {
  DEFAULT_SCREEN_MODEL,
  SCREEN_URL,
  SCREEN_WARNINGS,
  decisionFields,
  parseScreenContent,
  screenConfig,
  screenNewWrites,
  screenRequest,
} from "@/features/radar/screen";

function notice(overrides: Partial<ParsedNotice> = {}): ParsedNotice {
  return {
    source: "find-a-tender",
    noticeId: "000001-2026",
    ocid: null,
    title: "Supply and installation of gym equipment",
    description: "Fitness suite for a leisure centre",
    buyer: "Example Council",
    valueAmount: 80000,
    valueCurrency: "GBP",
    deadline: null,
    expectedAwardDate: null,
    cpvCodes: ["37420000"],
    region: null,
    url: "https://www.find-tender.service.gov.uk/Notice/000001-2026",
    publishedAt: "2026-12-01T00:00:00.000Z",
    tags: ["tender"],
    raw: {},
    opportunityType: "tender",
    decisionStatus: null,
    decisionDate: null,
    lpa: null,
    siteAddress: null,
    postcode: null,
    applicant: null,
    agent: null,
    scopeSummary: "Fitness suite",
    facilityTypes: [],
    contactName: null,
    contactEmail: null,
    contactPhone: null,
    ...overrides,
  };
}

function write(id: string, title = "Supply and installation of gym equipment"): NoticeWrite {
  const plan = planNoticeWrites({
    notices: [notice({ noticeId: id, title })],
    existingKeys: new Set(),
    config: DEFAULT_RADAR_SETTINGS,
  });
  const row = plan.writes[0];
  if (!row) throw new Error("expected a stage-1 write");
  return row;
}

function jsonReply(payload: unknown, status = 200) {
  return new Response(JSON.stringify(status === 200 ? { choices: [{ message: { content: JSON.stringify(payload) } }] } : { error: payload }), {
    status,
    headers: { "content-type": "application/json" },
  });
}

const relevant = { relevant: true, fit_score: 86, category: "equipment_supply", reason: "Leisure centre fitness equipment." };
const cleaning = { relevant: false, fit_score: 8, category: "not_a_fit", reason: "Cleaning contract, no gym equipment." };
const config = { key: "sk-test", model: DEFAULT_SCREEN_MODEL, cap: 40, concurrency: 1 };
const sleep = async () => undefined;

describe("radar screening", () => {
  it("uses gpt-6-luna with structured output and no reasoning by default", () => {
    expect(screenConfig({})).toEqual({ key: "", model: "gpt-6-luna", cap: 40, concurrency: 4 });
    expect(screenConfig({ OPENAI_SCREEN_MODEL: "gpt-4o-mini", OPENAI_SCREEN_CAP: "0", OPENAI_SCREEN_CONCURRENCY: "99" })).toMatchObject({
      model: "gpt-4o-mini",
      cap: 1,
      concurrency: 8,
    });
    const body = screenRequest("gpt-6-luna", {
      id: "a",
      title: "Garage gym",
      buyer: "A householder",
      description: "Pool cleaning and catering",
      cpvCodes: [],
      valueAmount: null,
    });
    expect(body.model).toBe("gpt-6-luna");
    expect(body.reasoning_effort).toBe("none");
    expect(JSON.stringify(body)).toContain("garage");
    expect(JSON.stringify(body)).toContain("dental");
    expect(JSON.stringify(body)).not.toContain("sk-");
    expect(screenRequest("gpt-4o-mini", { id: "a", title: "Gym", buyer: "School", description: "Equipment", cpvCodes: [], valueAmount: 1 }).reasoning_effort).toBeUndefined();
  });

  it("keeps a one-line decision and rejects a contradictory fit", () => {
    const parsed = parseScreenContent(`{"relevant":true,"fit_score":82.4,"category":"installation","reason":"School\\ngym fit-out."}`);
    expect(parsed?.reason).toBe("School gym fit-out.");
    expect(parsed?.fitScore).toBe(82);
    const fields = decisionFields(parsed!, "gpt-6-luna", "2026-12-14T00:00:00.000Z");
    expect(fields.screen_status).toBe("relevant");
    expect(decisionFields({ relevant: true, fitScore: 90, category: "not_a_fit", reason: "Pool only." }, "gpt-6-luna", "2026-12-14T00:00:00.000Z").screen_status).toBe("rejected");
    expect(parseScreenContent("")).toBeNull();
    expect(parseScreenContent("{\"relevant\":true}")).toBeNull();
  });

  it("does not call OpenAI when the key is missing and leaves stage 1 unchanged", async () => {
    const fetchImpl = vi.fn();
    const row = write("000010-2026");
    const result = await screenNewWrites({
      writes: [row],
      existingKeys: new Set(),
      config: { ...config, key: "" },
      fetchImpl,
    });
    expect(fetchImpl).not.toHaveBeenCalled();
    expect(result.warning).toBe(SCREEN_WARNINGS.missingKey);
    expect(result.writes[0]).toEqual(row);
    expect(result.writes[0]?.screen_status).toBeUndefined();
  });

  it("screens only new notices and stores the model decision", async () => {
    const seen: string[] = [];
    const fetchImpl = vi.fn(async (_url: RequestInfo | URL, init?: RequestInit) => {
      seen.push(String(init?.headers && (init.headers as Record<string, string>).authorization));
      const body = JSON.parse(String(init?.body)) as { messages: { content: string }[] };
      const text = body.messages.map((message) => message.content).join("\n");
      return jsonReply(text.includes("Cleaning") ? cleaning : relevant);
    });
    const fresh = write("000011-2026", "Supply and installation of gym equipment");
    const old = write("000012-2026", "Cleaning contract for a leisure centre");
    const result = await screenNewWrites({
      writes: [fresh, old],
      existingKeys: new Set(["find-a-tender:000012-2026"]),
      config,
      fetchImpl,
      sleep,
      now: new Date("2026-12-14T08:00:00.000Z"),
    });
    expect(fetchImpl).toHaveBeenCalledTimes(1);
    expect(fetchImpl.mock.calls[0]?.[0]).toBe(SCREEN_URL);
    expect(seen).toEqual(["Bearer sk-test"]);
    expect(result.writes[0]).toMatchObject({
      screen_status: "relevant",
      screen_relevant: true,
      screen_fit_score: 86,
      screen_category: "equipment_supply",
      screen_reason: "Leisure centre fitness equipment.",
      screen_model: "gpt-6-luna",
      screened_at: "2026-12-14T08:00:00.000Z",
    });
    expect(result.writes[1]?.screen_status).toBeUndefined();
    expect(result.rejected).toBe(0);
  });

  it("stops on quota or auth without retrying and still returns the writes", async () => {
    const quota = vi.fn(async () => jsonReply({ code: "insufficient_quota" }, 429));
    const rows = [write("000021-2026"), write("000022-2026", "Pool cleaning contract")];
    const stopped = await screenNewWrites({
      writes: rows,
      existingKeys: new Set(),
      config,
      fetchImpl: quota,
      sleep,
    });
    expect(quota).toHaveBeenCalledTimes(1);
    expect(stopped.warning).toBe(SCREEN_WARNINGS.quota);
    expect(stopped.writes.every((row) => row.screen_status == null)).toBe(true);

    const auth = vi.fn(async () => new Response("no", { status: 401 }));
    const denied = await screenNewWrites({
      writes: rows,
      existingKeys: new Set(),
      config,
      fetchImpl: auth,
      sleep,
    });
    expect(auth).toHaveBeenCalledTimes(1);
    expect(denied.warning).toBe(SCREEN_WARNINGS.auth);
  });

  it("retries 429 and 500 and then keeps a bad reply as not screened", async () => {
    let calls = 0;
    const fetchImpl = vi.fn(async () => {
      calls += 1;
      if (calls === 1) return new Response("busy", { status: 429 });
      if (calls === 2) return new Response("down", { status: 503 });
      return jsonReply(cleaning);
    });
    const retried = await screenNewWrites({
      writes: [write("000031-2026", "Cleaning contract for a leisure centre")],
      existingKeys: new Set(),
      config,
      fetchImpl,
      sleep,
    });
    expect(calls).toBe(3);
    expect(retried.writes[0]?.screen_status).toBe("rejected");
    expect(retried.writes[0]?.screen_reason).toBe("Cleaning contract, no gym equipment.");

    const unread = await screenNewWrites({
      writes: [write("000032-2026")],
      existingKeys: new Set(),
      config,
      fetchImpl: async () => new Response(JSON.stringify({ choices: [{ message: { content: "nope" } }] }), { status: 200 }),
      sleep,
    });
    expect(unread.warning).toBe(SCREEN_WARNINGS.unread);
    expect(unread.writes[0]?.screen_status).toBeUndefined();
  });

  it("caps a run and bounds concurrency", async () => {
    let active = 0;
    let max = 0;
    const fetchImpl = vi.fn(async () => {
      active += 1;
      max = Math.max(max, active);
      await new Promise((resolve) => setTimeout(resolve, 15));
      active -= 1;
      return jsonReply(relevant);
    });
    const rows = ["000041-2026", "000042-2026", "000043-2026"].map((id) => write(id));
    const result = await screenNewWrites({
      writes: rows,
      existingKeys: new Set(),
      config: { ...config, cap: 2, concurrency: 2 },
      fetchImpl,
      sleep,
    });
    expect(fetchImpl).toHaveBeenCalledTimes(2);
    expect(max).toBeLessThanOrEqual(2);
    expect(result.screened).toBe(2);
    expect(result.writes[2]?.screen_status).toBeUndefined();
    expect(result.warning).toBe(SCREEN_WARNINGS.cap);
  });
});
