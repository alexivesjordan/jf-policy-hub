import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const sql = readFileSync(new URL("../../../supabase/migrations/20261214180000_install_notify_recipients.sql", import.meta.url), "utf8");

describe("install notification migration", () => {
  it("seeds profile ids by name and does not store an address", () => {
    expect(sql).toContain("'alex ives'");
    expect(sql).toContain("'simon darlow'");
    expect(sql).not.toMatch(/@/);
    expect(sql).toContain("profile_id uuid primary key");
    expect(sql).toContain("enable row level security");
    expect(sql).toContain("revoke all on function public.install_notification_audience(uuid) from public, anon, authenticated");
    expect(sql).toContain("grant execute on function public.install_notification_audience(uuid) to service_role");
  });
});
