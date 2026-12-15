import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const migration = readFileSync(
  new URL("../../../supabase/migrations/20261215113520_install_quote_price_helpers.sql", import.meta.url),
  "utf8",
);
const testSql = readFileSync(
  new URL("../../../supabase/tests/install_quote_price_helpers.sql", import.meta.url),
  "utf8",
);

describe("install quote price helpers", () => {
  it("restores the three helpers and does not rewrite install_book", () => {
    expect(migration).toContain("create or replace function ops.install_money_same(p_left text, p_right text)");
    expect(migration).toContain("create or replace function ops.install_lines_match(p_left jsonb, p_right jsonb)");
    expect(migration).toContain("create or replace function ops.install_quote_price_matches(p_payload jsonb, p_expected jsonb)");
    expect(migration.match(/set search_path = pg_catalog/g)).toHaveLength(3);
    expect(migration).toContain("revoke all on function ops.install_money_same(text, text) from public, anon, authenticated");
    expect(migration).toContain("revoke all on function ops.install_lines_match(jsonb, jsonb) from public, anon, authenticated");
    expect(migration).toContain("revoke all on function ops.install_quote_price_matches(jsonb, jsonb) from public, anon, authenticated");
    expect(migration).not.toMatch(/function public\.install_book/);
    expect(testSql).toContain("ops.install_money_same(text,text)");
    expect(testSql).toContain("ops.install_lines_match(jsonb,jsonb)");
    expect(testSql).toContain("ops.install_quote_price_matches(jsonb,jsonb)");
  });
});
