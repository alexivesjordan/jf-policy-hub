import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

function source(relative: string) {
  return readFileSync(path.join(process.cwd(), relative), "utf8");
}

describe("private install quote drafts", () => {
  it("prices without writing the remembered customer segment", () => {
    const pricing = source("src/features/operations/price-actions.ts");
    expect(pricing).not.toContain("orbit_remember_segment");
    expect(pricing).toContain("segment: draft.segment || null");
    expect(source("src/features/sales/install-actions.ts")).toContain("install_remember_booked_segment");
  });

  it("purges only expired quotes that nothing still points at", () => {
    const sql = source("supabase/migrations/20261204211000_install_quote_private_drafts.sql");
    expect(sql).toContain("expires_at = now() + interval '7 days'");
    expect(sql).toContain("pg_advisory_xact_lock");
    expect(sql).toContain("not exists (\n      select 1 from ops.installs i where i.quote_id = q.id\n    )");
    expect(sql).toContain("ops.service_quotes");
    expect(sql).not.toContain("cron.schedule");
    expect(sql).not.toContain("perform public.install_purge_expired_quotes");
  });
});
