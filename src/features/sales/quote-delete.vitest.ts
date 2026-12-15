import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const sql = readFileSync(path.join(process.cwd(), "supabase/migrations/20261215170000_sales_quote_delete.sql"), "utf8");
const fn = sql.slice(sql.indexOf("function public.sales_quote_delete"), sql.indexOf("comment on function public.sales_quote_delete"));

describe("sales quote delete", () => {
  it("is a pinned security-definer call for sales edit", () => {
    expect(fn).toContain("security definer");
    expect(fn).toContain("set search_path = pg_catalog, ops, core, public");
    expect(fn).toContain("public.workspace_can('sales', 'edit')");
    expect(fn).toContain("perform ops.sales_quote_booked_error(v_install.status)");
    expect(sql).toContain("That quote is already booked.");
    expect(sql).toContain("That quote is already scheduled as an install.");
    expect(fn).toContain("delete from ops.install_reservations");
    expect(fn).toContain("insert into core.audit_log");
    expect(fn).toContain("delete from ops.install_quotes");
    expect(fn).toContain("delete from ops.service_quotes");
    expect(sql).toContain("revoke all on function public.sales_quote_delete(uuid) from public, anon");
    expect(sql).toContain("grant execute on function public.sales_quote_delete(uuid) to authenticated, service_role");
    expect(sql).toContain("revoke all on function ops.sales_quote_booked_error(text) from public, anon, authenticated");
  });
});
