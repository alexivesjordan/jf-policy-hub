import { describe, expect, it } from "vitest";
import { installStartBlock, isLocalSite } from "@/lib/pulse/install-dates";

describe("install start dates", () => {
  it("blocks weekends for every site", () => {
    expect(installStartBlock("2026-12-19", 1, true)).toBe("Weekend");
    expect(installStartBlock("2026-12-20", 1, false)).toBe("Weekend");
  });

  it("keeps a non-local multi-day install inside one Monday to Friday", () => {
    expect(installStartBlock("2026-12-18", 2, false)).toBe("Spans a weekend");
    expect(installStartBlock("2026-12-17", 3, false)).toBe("Spans a weekend");
    expect(installStartBlock("2026-12-17", 2, false)).toBeNull();
    expect(installStartBlock("2026-12-14", 5, false)).toBeNull();
    expect(installStartBlock("2026-12-14", 6, false)).toBeNull();
    expect(installStartBlock("2026-12-18", 4, false)).toBeNull();
    expect(installStartBlock("2026-12-18", 1, false)).toBeNull();
  });

  it("lets a local install resume on Monday", () => {
    expect(installStartBlock("2026-12-18", 2, true)).toBeNull();
    expect(installStartBlock("2026-12-17", 3, true)).toBeNull();
    expect(isLocalSite(15, 30)).toBe(true);
    expect(isLocalSite(30, 30)).toBe(true);
    expect(isLocalSite(31, 30)).toBe(false);
    expect(isLocalSite(null, 30)).toBe(false);
  });
});
