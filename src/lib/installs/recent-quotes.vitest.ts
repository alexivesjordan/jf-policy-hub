import { describe, expect, it } from "vitest";
import { collapseRecentQuotes, type RecentQuote } from "@/lib/installs/recent-quotes";

function row(partial: Partial<RecentQuote> & Pick<RecentQuote, "id" | "orderNumber" | "updatedAt">): RecentQuote {
  return {
    customerName: "Gym",
    installPrice: 100,
    booked: false,
    ...partial,
  };
}

describe("recent quotes", () => {
  it("keeps the newest row for an order and sorts newest first", () => {
    const rows = collapseRecentQuotes([
      row({ id: "old", orderNumber: "SO-10", updatedAt: "2026-12-01T10:00:00.000Z", installPrice: 80 }),
      row({ id: "other", orderNumber: "SO-11", updatedAt: "2026-12-03T10:00:00.000Z", booked: true }),
      row({ id: "new", orderNumber: "SO - 10", updatedAt: "2026-12-02T10:00:00.000Z", installPrice: 90 }),
    ]);
    expect(rows.map((item) => item.id)).toEqual(["other", "new"]);
    expect(rows[1]?.installPrice).toBe(90);
  });
});
