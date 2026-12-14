import { describe, expect, it } from "vitest";
import { assertOfficialFeedUrl, daySlices, DEFAULT_LOOKBACK_DAYS, fetchReleasePages, feedRetryDelayMs, feedUrl, FTS_MAX_PAGES, ingestWindow, parseReleases } from "@/features/radar/feed";
import { fromOcdsRelease, releaseKept } from "@/features/radar/parse";
import { authorisedCron } from "@/features/radar/cron-auth";
import { parseRadarSettings } from "@/features/radar/settings";

const release = {
  id: "112323-2026",
  ocid: "ocds-h6vhtk-07c518",
  date: "2026-11-26T17:14:31Z",
  tag: ["tender"],
  buyer: { name: "Royal Cornwall Hospital Trust" },
  tender: {
    title: "Gym equipment for the leisure centre",
    description: "Strength equipment",
    classification: { scheme: "CPV", id: "37420000" },
    value: { amount: 50000, currency: "GBP" },
    tenderPeriod: { endDate: "2027-01-07T12:00:00Z" },
    awardPeriod: { startDate: "2027-02-26T00:00:00Z" },
    items: [{ additionalClassifications: [{ scheme: "CPV", id: "37421000-8" }], deliveryAddresses: [{ region: "South West" }] }],
    documents: [{ url: "https://evil.example/notice" }, { url: "https://www.find-tender.service.gov.uk/Notice/112323-2026" }],
  },
};

describe("radar feed and review handoff", () => {
  it("reads an OCDS release and ignores an unofficial document link", () => {
    const notice = fromOcdsRelease("find-a-tender", release);
    expect(notice?.noticeId).toBe("112323-2026");
    expect(notice?.buyer).toBe("Royal Cornwall Hospital Trust");
    expect(notice?.valueAmount).toBe(50000);
    expect(notice?.expectedAwardDate).toBe("2027-02-26");
    expect(notice?.region).toBe("South West");
    expect(notice?.cpvCodes).toEqual(["37420000", "37421000"]);
    expect(notice?.url).toBe("https://www.find-tender.service.gov.uk/Notice/112323-2026");
    expect(fromOcdsRelease("contracts-finder", {
      ...release,
      id: "cf-1",
      parties: [{ name: "Loughborough College Group", roles: ["buyer"], address: { locality: "Loughborough", countryName: "UK" } }],
      tender: {
        ...release.tender,
        items: [{ deliveryAddresses: [{ countryName: "British Oversea Territories" }, { countryName: "United Kingdom" }] }],
      },
    })?.region).toBe("Loughborough");
    expect(fromOcdsRelease("contracts-finder", { ...release, id: "" })).toBeNull();
  });

  it("rejects a feed URL that is not the official search endpoint", () => {
    expect(() => assertOfficialFeedUrl("find-a-tender", "https://evil.example/api/1.0/ocdsReleasePackages")).toThrow(/permitted/);
    expect(() => assertOfficialFeedUrl("find-a-tender", "http://www.find-tender.service.gov.uk/api/1.0/ocdsReleasePackages")).toThrow(/permitted/);
    expect(feedUrl("contracts-finder", "2026-11-24")).toMatch(/stages=tender/);
    expect(feedUrl("contracts-finder", "2026-11-24", { stage: "planning" })).toMatch(/stages=planning/);
    const fts = feedUrl("find-a-tender", "2026-11-24T00:00:00", { to: "2026-11-25T00:00:00" });
    expect(fts).not.toMatch(/stages=/);
    expect(fts).toMatch(/updatedFrom=2026-11-24T00%3A00%3A00/);
    expect(fts).toMatch(/updatedTo=2026-11-25T00%3A00%3A00/);
    expect(ingestWindow(new Date("2026-12-07T00:00:00Z"), 2).days).toBe(2);
    expect(ingestWindow(new Date("2026-12-07T00:00:00Z"), 0).days).toBe(DEFAULT_LOOKBACK_DAYS);
    expect(ingestWindow(new Date("2026-12-07T00:00:00Z"), 180).days).toBe(180);
    expect(ingestWindow(new Date("2026-12-07T00:00:00Z"), 400).days).toBe(180);
  });

  it("follows the next page only on the official host", async () => {
    const start = feedUrl("find-a-tender", "2026-11-24T00:00:00");
    const calls: string[] = [];
    const fetchImpl = (async (input: RequestInfo | URL) => {
      const url = String(input);
      calls.push(url);
      const next = calls.length === 1
        ? "https://www.find-tender.service.gov.uk/api/1.0/ocdsReleasePackages?limit=100&stages=tender&cursor=abc"
        : "https://evil.example/api/1.0/ocdsReleasePackages?cursor=1";
      return new Response(JSON.stringify({
        releases: [{ id: `n-${calls.length}` }],
        links: { next },
      }), { status: 200, headers: { "content-type": "application/json" } });
    }) as typeof fetch;
    const batch = await fetchReleasePages("find-a-tender", start, fetchImpl, { sleep: async () => undefined });
    expect(batch.pages).toBe(2);
    expect(batch.releases).toHaveLength(2);
    expect(batch.truncated).toBe(false);
    expect(calls).toHaveLength(2);
    expect(calls[1]).toMatch(/^https:\/\/www\.find-tender\.service\.gov\.uk\//);
  });

  it("authorises the cron header and checks settings input", () => {
    expect(authorisedCron("Bearer secret", "")).toBe(false);
    expect(authorisedCron("Bearer no", "secret")).toBe(false);
    expect(authorisedCron("Bearer secret", "secret")).toBe(true);
    expect(parseRadarSettings({ keywords: "gym\nfitness", cpvCodes: "3742\nbad", bands: [] }).ok).toBe(false);
    const parsed = parseRadarSettings({
      keywords: "Gym\ngym\nleisure centre",
      cpvCodes: "37420000-8",
      bands: [{ label: "Core", min: "1000", max: "5000", points: "10" }, { label: "", min: "", max: "", points: "" }],
    });
    expect(parsed.ok).toBe(true);
    if (parsed.ok) {
      expect(parsed.config.keywords).toEqual(["gym", "leisure centre"]);
      expect(parsed.config.cpvCodes).toEqual(["37420000"]);
      expect(parsed.config.valueBands).toHaveLength(1);
    }
  });

  it("keeps procurement-act tags and drops the rest", () => {
    expect(releaseKept({ tag: ["tender"] })).toBe(true);
    expect(releaseKept({ tag: ["tenderUpdate"] })).toBe(true);
    expect(releaseKept({ tag: ["planning"] })).toBe(true);
    expect(releaseKept({ tag: ["planningUpdate"] })).toBe(true);
    expect(releaseKept({ tag: ["tenderAmendment"] })).toBe(true);
    expect(releaseKept({ tag: ["award", "contract"] })).toBe(true);
    expect(releaseKept({ tag: ["compiled"] })).toBe(false);
    expect(releaseKept({ tag: [] })).toBe(false);
    const parsed = parseReleases("find-a-tender", [{ id: "1", tag: ["compiled"], tender: { title: "Ignore" } }, release]);
    expect(parsed.dropped).toBe(1);
    expect(parsed.notices).toHaveLength(1);
  });

  it("reads tender.additionalClassifications", () => {
    const notice = fromOcdsRelease("find-a-tender", {
      ...release,
      tender: {
        ...release.tender,
        classification: { scheme: "CPV", id: "45000000" },
        additionalClassifications: [{ scheme: "CPV", id: "37440000" }, { scheme: "CPV", id: "51121000-1" }],
        items: [],
      },
    });
    expect(notice?.cpvCodes).toEqual(["45000000", "37440000", "51121000"]);
  });

  it("slices a lookback into one-day windows", () => {
    const slices = daySlices("2026-11-01T00:00:00", "2026-11-03T06:00:00");
    expect(slices).toEqual([
      { from: "2026-11-01T00:00:00", to: "2026-11-02T00:00:00" },
      { from: "2026-11-02T00:00:00", to: "2026-11-03T00:00:00" },
      { from: "2026-11-03T00:00:00", to: "2026-11-03T06:00:00" },
    ]);
    expect(daySlices("2026-12-14T00:00:00", "2026-12-14T00:00:00")).toEqual([]);
    expect(ingestWindow(new Date("2026-12-14T12:00:00Z"), DEFAULT_LOOKBACK_DAYS).days).toBe(3);
  });

  it("honours Retry-After and stops after two retries", async () => {
    expect(feedRetryDelayMs("2", 0)).toBe(2_000);
    expect(feedRetryDelayMs("120", 0)).toBe(30_000);
    const sleeps: number[] = [];
    let calls = 0;
    const fetchImpl = (async () => {
      calls += 1;
      if (calls < 3) return new Response("{}", { status: 429, headers: { "retry-after": "2", "content-type": "application/json" } });
      return new Response(JSON.stringify({ releases: [{ id: "ok" }] }), { status: 200, headers: { "content-type": "application/json" } });
    }) as typeof fetch;
    const start = feedUrl("find-a-tender", "2026-12-03T00:00:00", { to: "2026-12-04T00:00:00" });
    const batch = await fetchReleasePages("find-a-tender", start, fetchImpl, {
      sleep: async (ms) => { sleeps.push(ms); },
      maxPages: FTS_MAX_PAGES,
    });
    expect(calls).toBe(3);
    expect(sleeps).toEqual([2_000, 2_000]);
    expect(batch.releases).toHaveLength(1);
    expect(batch.truncated).toBe(false);

    let capped = 0;
    const failing = (async () => {
      capped += 1;
      return new Response("{}", { status: 429, headers: { "retry-after": "1", "content-type": "application/json" } });
    }) as typeof fetch;
    await expect(fetchReleasePages("find-a-tender", start, failing, { sleep: async () => undefined })).rejects.toThrow(/429/);
    expect(capped).toBe(3);
  });

  it("sets truncated when the page cap still has a next link", async () => {
    const fetchImpl = (async () => new Response(JSON.stringify({
      releases: [{ id: "n" }],
      links: { next: "https://www.find-tender.service.gov.uk/api/1.0/ocdsReleasePackages?limit=100&cursor=more" },
    }), { status: 200, headers: { "content-type": "application/json" } })) as typeof fetch;
    const batch = await fetchReleasePages("find-a-tender", feedUrl("find-a-tender", "2026-12-03T00:00:00"), fetchImpl, {
      maxPages: 1,
      sleep: async () => undefined,
    });
    expect(batch.pages).toBe(1);
    expect(batch.truncated).toBe(true);
  });
});
