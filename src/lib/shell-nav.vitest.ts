import { describe, expect, it } from "vitest";
import { ENGINEER_NAV, navItemActive, visibleNav } from "@/lib/shell-nav";
import type { Profile } from "@/lib/types";
import { pulseModules } from "@/modules/registry";

const profile = {
  id: "1",
  email: "a@jordanfitness.com",
  full_name: "A",
  role: "staff",
  is_active: true,
  access_granted: true,
  last_sign_in_at: null,
  created_at: "",
  updated_at: "",
} as Profile;

describe("module nav", () => {
  it("keeps My jobs exact so tasks and the calendar are separate", () => {
    expect(navItemActive("/field", "/field")).toBe(true);
    expect(navItemActive("/field", "/field/tasks")).toBe(false);
    expect(navItemActive("/field/tasks", "/field/tasks")).toBe(true);
    expect(ENGINEER_NAV.map((item) => item.label)).toEqual(["My jobs", "My day", "My tasks", "Calendar"]);
    expect(navItemActive("/service", "/service/day")).toBe(false);
    expect(navItemActive("/service/day", "/service/day")).toBe(true);
    expect(navItemActive("/service/day", "/service/job/aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1")).toBe(true);
  });

  it("treats overview routes as exact", () => {
    expect(navItemActive("/sales", "/sales")).toBe(true);
    expect(navItemActive("/sales", "/sales/installs")).toBe(false);
    expect(navItemActive("/sales/installs", "/sales/installs/abc")).toBe(true);
    expect(navItemActive("/sales/quotes", "/sales/quotes")).toBe(true);
  });

  it("groups office setup and drops the old jobs links", () => {
    const operations = visibleNav(pulseModules.find((module) => module.id === "operations")?.nav ?? [], profile, true);
    expect(operations.map((item) => item.label)).toEqual(["Overview", "Schedule", "Installs", "Fleet", "Tasks", "Setup"]);
    expect(operations.find((item) => item.label === "Setup")?.children?.map((item) => item.label)).toEqual([
      "Subcontractors",
      "Effort tables",
      "Gate overrides",
      "Visit documents",
    ]);
  });

  it("sends People to Overview, Calendar, and Policies", () => {
    const people = visibleNav(pulseModules.find((module) => module.id === "people")?.nav ?? [], profile, true);
    expect(people.map((item) => item.label)).toEqual(["Overview", "Team", "Time off", "Cases", "Calendar", "Policies"]);
    expect(people.map((item) => item.href)).toEqual(["/people", "/people/team", "/people/time-off", "/people/cases", "/people/calendar", "/policies"]);
  });

  it("groups commercial invoices and keeps Generate off the search page", () => {
    const logistics = visibleNav(pulseModules.find((module) => module.id === "logistics")?.nav ?? [], profile, false);
    expect(logistics.map((item) => item.label)).toEqual(["Commercial Invoices", "Customer details", "Pack estimate", "Load plan", "Packaging", "Customs statements", "Landed cost"]);
    const children = logistics[0]?.children ?? [];
    expect(children.map((item) => item.label)).toEqual(["Generate a Commercial Invoice", "Search Commercial Invoices"]);
    expect(navItemActive(children[0]!.href, "/logistics/commercial-invoices/search", children[0]!.exact)).toBe(false);
    expect(navItemActive(children[1]!.href, "/logistics/commercial-invoices/search", children[1]!.exact)).toBe(true);
    expect(navItemActive(children[0]!.href, "/logistics/commercial-invoices", children[0]!.exact)).toBe(true);
  });

  it("adds Routes and Plans to Service", () => {
    const service = visibleNav(pulseModules.find((module) => module.id === "service")?.nav ?? [], profile, false);
    expect(service.map((item) => item.label)).toEqual(["Board", "My day", "Routes", "Plans"]);
    expect(service.map((item) => item.href)).toEqual(["/service", "/service/day", "/service/routes", "/service/plans"]);
  });

  it("opens Quotes on the quotes list", () => {
    const sales = visibleNav(pulseModules.find((module) => module.id === "sales")?.nav ?? [], profile, false);
    const quotes = sales.find((item) => item.label === "Quotes");
    expect(sales.map((item) => item.label)).toEqual(["Overview", "Installs", "Order tracking", "Radar", "Tenders", "Quotes"]);
    expect(quotes?.href).toBe("/sales/quotes");
    expect(quotes?.children).toBeUndefined();
    expect(sales.flatMap((item) => [item.label, ...(item.children?.map((child) => child.label) ?? [])])).not.toContain("Install quoting");
    expect(sales.flatMap((item) => [item.label, ...(item.children?.map((child) => child.label) ?? [])])).not.toContain("Warranties & servicing");
    expect(navItemActive("/sales/quotes", "/sales/quotes")).toBe(true);
    expect(navItemActive("/sales/quotes", "/sales/quotes/aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1")).toBe(true);
    expect(navItemActive("/sales", "/sales/quotes")).toBe(false);
    expect(navItemActive("/sales/installs", "/sales/quotes")).toBe(false);
  });
});
