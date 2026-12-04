import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { lineKey, moneySame, orderMoneyChanged } from "@/lib/installs/quote-price-check";

const lines = [
  { sku: "B", qty: 2, lineNet: 10 },
  { sku: "A", qty: 1, lineNet: 5.5 },
];

describe("booking price check", () => {
  it("treats penny-equal amounts as the same price", () => {
    expect(moneySame(12, 12.001)).toBe(true);
    expect(moneySame(12, 12.02)).toBe(false);
    expect(moneySame(null, null)).toBe(true);
    expect(moneySame(null, 0)).toBe(false);
  });

  it("returns the existing install before sending another access email", () => {
    const action = readFileSync(path.join(process.cwd(), "src/features/sales/install-actions.ts"), "utf8");
    const booked = action.indexOf("if (install?.alreadyBooked)");
    const email = action.indexOf("issueInstallAccess({");
    expect(booked).toBeGreaterThan(0);
    expect(booked).toBeLessThan(email);
    const sql = readFileSync(path.join(process.cwd(), "supabase/migrations/20261204221000_install_book_idempotent_price.sql"), "utf8");
    expect(sql).toContain("alreadyBooked");
    expect(sql).toContain("The price changed. Review it, then book again.");
    expect(sql).toContain("That order is already booked.");
  });

  it("ignores line order and notices a changed total or line", () => {
    const draft = { goodsNet: 15.5, orderNet: 20, lines };
    expect(orderMoneyChanged(draft, { ...draft, lines: [...lines].reverse() })).toBe(false);
    expect(orderMoneyChanged(draft, { ...draft, orderNet: 21 })).toBe(true);
    expect(orderMoneyChanged(draft, { ...draft, lines: [{ sku: "A", qty: 1, lineNet: 5.5 }] })).toBe(true);
    expect(lineKey(lines)).toBe(lineKey([...lines].reverse()));
  });
});
