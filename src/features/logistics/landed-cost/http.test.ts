import { afterEach, describe, expect, it, vi } from "vitest";
import { fetchOfficial } from "@/features/logistics/landed-cost/http";

const TARIFF = "https://www.trade-tariff.service.gov.uk/api/v2/commodities/9506919000";

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("official tariff fetch", () => {
  it("retries a rate limit and returns the page", async () => {
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(new Response("Rate limit exceeded.", { status: 429 }))
      .mockResolvedValueOnce(new Response("<html>duty</html>", { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);
    await expect(fetchOfficial(TARIFF)).resolves.toContain("duty");
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("does not retry a missing commodity", async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response("missing", { status: 404 }));
    vi.stubGlobal("fetch", fetchMock);
    await expect(fetchOfficial(TARIFF)).rejects.toThrow("That commodity code was not found.");
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("still fails when the service keeps refusing", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response("down", { status: 503 })));
    await expect(fetchOfficial(TARIFF)).rejects.toThrow("The tariff service is unavailable.");
  }, 10_000);
});
