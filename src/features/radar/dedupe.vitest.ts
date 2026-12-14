import { describe, expect, it } from "vitest";
import { collapseByOcid, dedupeNotices, noticeKey } from "@/features/radar/dedupe";
import { isPreMarketNotice, planNoticeWrites } from "@/features/radar/plan";
import { DEFAULT_RADAR_SETTINGS } from "@/features/radar/defaults";
import type { ParsedNotice } from "@/features/radar/types";

function notice(overrides: Partial<ParsedNotice> = {}): ParsedNotice {
  return {
    source: "find-a-tender",
    noticeId: "000001-2026",
    ocid: "ocds-h6vhtk-000001",
    title: "Gym equipment supply",
    description: "Strength equipment for a leisure centre",
    buyer: "Test Council",
    valueAmount: 40000,
    valueCurrency: "GBP",
    deadline: "2027-06-01T12:00:00.000Z",
    expectedAwardDate: "2027-01-15",
    cpvCodes: ["37420000"],
    region: "East of England",
    url: "https://www.find-tender.service.gov.uk/Notice/000001-2026",
    publishedAt: "2026-11-20T09:00:00.000Z",
    tags: ["tender"],
    raw: { id: "000001-2026" },
    opportunityType: "tender",
    decisionStatus: null,
    decisionDate: null,
    lpa: null,
    siteAddress: null,
    postcode: null,
    applicant: "Test Council",
    agent: null,
    scopeSummary: "Strength equipment for a leisure centre",
    facilityTypes: ["Leisure centre"],
    contactName: null,
    contactEmail: null,
    contactPhone: null,
    ...overrides,
  };
}

describe("radar dedupe", () => {
  it("keeps one row per source and notice id, preferring the later publication", () => {
    const older = notice({ publishedAt: "2026-11-01T00:00:00.000Z", title: "Older" });
    const newer = notice({ publishedAt: "2026-11-20T00:00:00.000Z", title: "Newer" });
    const other = notice({ noticeId: "000002-2026", title: "Second" });
    const deduped = dedupeNotices([older, newer, newer, other]);
    expect(deduped).toHaveLength(2);
    expect(deduped.find((item) => item.noticeId === "000001-2026")?.title).toBe("Newer");
  });

  it("does not collapse the same notice id from two sources", () => {
    const fts = notice();
    const cf = notice({ source: "contracts-finder", url: "https://www.contractsfinder.service.gov.uk/Notice/000001-2026" });
    expect(noticeKey(fts)).not.toBe(noticeKey(cf));
    expect(dedupeNotices([fts, cf])).toHaveLength(2);
  });

  it("plans an insert once and an update when the notice already exists", () => {
    const first = planNoticeWrites({
      notices: [notice(), notice()],
      existingKeys: new Set(),
      config: DEFAULT_RADAR_SETTINGS,
    });
    expect(first.inserted).toBe(1);
    expect(first.updated).toBe(0);
    expect(first.writes[0]).not.toHaveProperty("status");
    const again = planNoticeWrites({
      notices: [notice({ title: "Gym equipment supply revised" })],
      existingKeys: new Set([noticeKey(notice())]),
      config: DEFAULT_RADAR_SETTINGS,
    });
    expect(again.updated).toBe(1);
    expect(again.inserted).toBe(0);
  });

  it("skips a new irrelevant notice and still refreshes one already stored", () => {
    const cleaning = notice({
      noticeId: "000009-2026",
      title: "Cleaning contract",
      description: "Cleaning services",
      cpvCodes: ["90910000"],
      tags: ["tender"],
    });
    const fresh = planNoticeWrites({ notices: [cleaning], existingKeys: new Set(), config: DEFAULT_RADAR_SETTINGS });
    expect(fresh.skipped).toBe(1);
    expect(fresh.writes).toHaveLength(0);
    const stored = planNoticeWrites({
      notices: [cleaning],
      existingKeys: new Set([noticeKey(cleaning)]),
      config: DEFAULT_RADAR_SETTINGS,
    });
    expect(stored.updated).toBe(1);
    expect(stored.writes[0]?.score).toBe(0);
  });

  it("does not write sales-owned fields from the feed", () => {
    const plan = planNoticeWrites({
      notices: [notice({ title: "Gym equipment", description: "Fitness suite" })],
      existingKeys: new Set(),
      config: DEFAULT_RADAR_SETTINGS,
    });
    expect(plan.writes).toHaveLength(1);
    const keys = Object.keys(plan.writes[0] ?? {});
    expect(keys).not.toContain("outreach_status");
    expect(keys).not.toContain("sales_notes");
    expect(keys).not.toContain("owner_id");
    expect(keys).not.toContain("next_follow_up");
  });

  it("drops an irrelevant award and keeps a fitness award", () => {
    const taxi = notice({
      tags: ["award"],
      title: "Taxi and MPV framework",
      description: "Passenger transport",
      buyer: "County Council",
      cpvCodes: ["60000000"],
    });
    expect(planNoticeWrites({ notices: [taxi], existingKeys: new Set(), config: DEFAULT_RADAR_SETTINGS }).writes).toHaveLength(0);
    const fitness = planNoticeWrites({ notices: [notice({ tags: ["award"] })], existingKeys: new Set(), config: DEFAULT_RADAR_SETTINGS });
    expect(fitness.writes).toHaveLength(1);
    expect(fitness.writes[0]?.project_status).toBe("awarded");
    const planning = planNoticeWrites({ notices: [notice({ tags: ["planning"], opportunityType: "planning" })], existingKeys: new Set(), config: DEFAULT_RADAR_SETTINGS });
    expect(planning.writes).toHaveLength(1);
    expect(planning.writes[0]?.pre_market).toBe(true);
    expect(isPreMarketNotice(notice({ tags: ["planning"], title: "Pipeline notice", description: "" }))).toBe(true);
    expect(isPreMarketNotice(notice({ source: "planit", tags: ["planning"], title: "Extension", description: "" }))).toBe(false);
  });

  it("collapses one procurement to one row by ocid", () => {
    const first = notice({ noticeId: "000010-2026", ocid: "ocds-same", publishedAt: "2026-12-01T00:00:00.000Z", title: "Original" });
    const update = notice({
      noticeId: "000011-2026",
      ocid: "ocds-same",
      publishedAt: "2026-12-02T00:00:00.000Z",
      title: "Revised deadline",
      tags: ["tenderUpdate"],
      deadline: "2027-02-01T12:00:00.000Z",
    });
    expect(collapseByOcid([first, update])).toHaveLength(1);
    const planned = planNoticeWrites({
      notices: [first, update],
      existingKeys: new Set(),
      config: DEFAULT_RADAR_SETTINGS,
      now: new Date("2026-12-14T00:00:00Z"),
    });
    expect(planned.writes).toHaveLength(1);
    expect(planned.inserted).toBe(1);
    expect(planned.writes[0]?.notice_id).toBe("000011-2026");
    expect(planned.writes[0]?.deadline).toBe("2027-02-01T12:00:00.000Z");
    const stored = planNoticeWrites({
      notices: [update],
      existingKeys: new Set([noticeKey(first)]),
      existingOcids: new Map([["find-a-tender:ocds-same", first.noticeId]]),
      config: DEFAULT_RADAR_SETTINGS,
      now: new Date("2026-12-14T00:00:00Z"),
    });
    expect(stored.updated).toBe(1);
    expect(stored.inserted).toBe(0);
    expect(stored.writes[0]?.notice_id).toBe(first.noticeId);
  });

  it("does not insert an update-only notice", () => {
    const update = notice({ noticeId: "000020-2026", tags: ["tenderAmendment"], deadline: "2027-03-01T00:00:00.000Z" });
    const fresh = planNoticeWrites({
      notices: [update],
      existingKeys: new Set(),
      config: DEFAULT_RADAR_SETTINGS,
      now: new Date("2026-12-14T00:00:00Z"),
    });
    expect(fresh.writes).toHaveLength(0);
    expect(fresh.skipped).toBe(1);
    const existing = planNoticeWrites({
      notices: [update],
      existingKeys: new Set([noticeKey(update)]),
      config: DEFAULT_RADAR_SETTINGS,
      now: new Date("2026-12-14T00:00:00Z"),
    });
    expect(existing.updated).toBe(1);
  });

  it("skips a tender whose deadline has passed and keeps awards and open early notices", () => {
    const now = new Date("2026-12-14T00:00:00Z");
    const expired = notice({ noticeId: "000030-2026", deadline: "2026-12-01T00:00:00.000Z", tags: ["tender"] });
    const skipped = planNoticeWrites({ notices: [expired], existingKeys: new Set(), config: DEFAULT_RADAR_SETTINGS, now });
    expect(skipped.writes).toHaveLength(0);
    const kept = planNoticeWrites({
      notices: [expired],
      existingKeys: new Set([noticeKey(expired)]),
      config: DEFAULT_RADAR_SETTINGS,
      now,
    });
    expect(kept.writes).toHaveLength(0);
    expect(kept.skipped).toBe(1);
    const award = planNoticeWrites({
      notices: [notice({ noticeId: "000031-2026", tags: ["award"], deadline: "2026-11-01T00:00:00.000Z" })],
      existingKeys: new Set(),
      config: DEFAULT_RADAR_SETTINGS,
      now,
    });
    expect(award.writes).toHaveLength(1);
    const early = planNoticeWrites({
      notices: [notice({ noticeId: "000032-2026", tags: ["planning"], deadline: null })],
      existingKeys: new Set(),
      config: DEFAULT_RADAR_SETTINGS,
      now,
    });
    expect(early.writes).toHaveLength(1);
    expect(early.writes[0]?.pre_market).toBe(true);
  });
});
