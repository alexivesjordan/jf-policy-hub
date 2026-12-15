import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { fieldPulseRedirect, logisticsRouteRedirect } from "@/lib/access";
import { switcherModules } from "@/lib/settings-nav";
import type { Profile } from "@/lib/types";
import { pulseModules } from "@/modules/registry";

function profile(partial: Partial<Profile>): Profile {
  return {
    id: "1",
    email: "ben.coe@jordanfitness.com",
    full_name: "Ben Coe",
    role: "staff",
    workspace_role: "member",
    is_active: true,
    access_granted: true,
    last_sign_in_at: null,
    created_at: "",
    updated_at: "",
    ...partial,
  };
}

/** Installer with Logistics edit, Operations edit, People view, and everything else none. */
const ben = profile({
  levels: {
    people: "view",
    service: "none",
    supply: "none",
    operations: "edit",
    sales: "none",
    finance: "none",
    logistics: "edit",
  },
});

const shells = [
  ["people", "src/app/(app)/layout.tsx"],
  ["operations", "src/app/(ops)/operations/layout.tsx"],
  ["field", "src/app/field/layout.tsx"],
  ["sales", "src/app/(sales)/sales/layout.tsx"],
  ["service", "src/app/(service)/service/layout.tsx"],
  ["logistics", "src/app/(logistics)/logistics/layout.tsx"],
  ["settings", "src/app/(settings)/settings/layout.tsx"],
  ["workspace", "src/app/(workspace)/workspace/layout.tsx"],
  ["home", "src/app/page.tsx"],
] as const;

describe("pulse selector", () => {
  it("lists the same granted pulses from every pulse", () => {
    const expected = ["people", "operations", "logistics"];
    for (const [pulse, file] of shells) {
      const source = readFileSync(path.join(process.cwd(), file), "utf8");
      expect(source, pulse).not.toContain("showLogistics");
      expect(source, pulse).not.toMatch(/canUseLogistics\([\s\S]*&&\s*!/);
      expect(switcherModules(pulseModules, ben).map((item) => item.id), pulse).toEqual(expected);
    }
  });

  it("shows Logistics for view and edit, and hides it for none", () => {
    const ids = (logistics: "view" | "edit" | "none") =>
      switcherModules(pulseModules, profile({ levels: { ...ben.levels, logistics } })).map((item) => item.id);
    expect(ids("view")).toContain("logistics");
    expect(ids("edit")).toContain("logistics");
    expect(ids("none")).not.toContain("logistics");
    expect(ids("none")).toEqual(["people", "operations"]);
  });

  it("points the database gate at the Logistics grant", () => {
    const sql = readFileSync(path.join(process.cwd(), "supabase/migrations/20261215191000_logistics_grant_route.sql"), "utf8");
    expect(sql).toContain("workspace_can('logistics', 'view')");
    expect(sql).not.toContain("is_field_engineer");
    const down = readFileSync(path.join(process.cwd(), "supabase/rollbacks/20261215191000_logistics_grant_route_down.sql"), "utf8");
    expect(down).toContain("is_field_engineer");
    expect(down).toContain("workspace_can('operations', 'view')");
  });

  it("does not open a pulse from another pulse's grant", () => {
    const ids = switcherModules(pulseModules, ben).map((item) => item.id);
    expect(ids).not.toContain("sales");
    expect(ids).not.toContain("service");
    expect(ids).not.toContain("finance");
    expect(ids).not.toContain("supply");
  });
});

describe("logistics route guard", () => {
  it("lets a view or edit user in, including a field engineer", () => {
    expect(logisticsRouteRedirect(profile({ levels: { logistics: "view" } }))).toBeNull();
    expect(logisticsRouteRedirect(profile({ levels: { logistics: "edit" } }))).toBeNull();
    expect(logisticsRouteRedirect(ben)).toBeNull();
  });

  it("refuses a none user, and does not accept an Operations grant instead", () => {
    expect(logisticsRouteRedirect(profile({ levels: { logistics: "none", operations: "edit" } }))).toBe("/no-access");
    expect(logisticsRouteRedirect(profile({ levels: { operations: "edit" } }))).toBe("/no-access");
    expect(logisticsRouteRedirect(profile({ levels: {} }))).toBe("/no-access");
  });

  it("sends a signed-out, inactive, or ungranted person to the matching page", () => {
    expect(logisticsRouteRedirect(null)).toBe("/login");
    expect(logisticsRouteRedirect(profile({ is_active: false, levels: { logistics: "edit" } }))).toBe("/account-inactive");
    expect(logisticsRouteRedirect(profile({ access_granted: false, levels: { logistics: "edit" } }))).toBe("/no-access");
  });
});

describe("field engineer redirects", () => {
  const paths = ["/people", "/operations", "/operations/documents", "/sales", "/service", "/logistics", "/logistics/commercial-invoices", "/field", "/settings"];

  it("does not send a Logistics grant back to the field home", () => {
    for (const path of paths.filter((item) => item.startsWith("/logistics"))) {
      expect(fieldPulseRedirect(path, "engineer", true), path).toBeNull();
      expect(fieldPulseRedirect(path, "engineer", false), path).toBeNull();
    }
  });

  it("sends an engineer without Operations to the field home, and keeps one who has it", () => {
    expect(fieldPulseRedirect("/operations", "engineer", false)).toBe("/field");
    expect(fieldPulseRedirect("/operations/installs", "engineer", false)).toBe("/field");
    expect(fieldPulseRedirect("/operations", "engineer", true)).toBeNull();
    expect(fieldPulseRedirect("/operations/documents", "engineer", false)).toBeNull();
  });

  it("leaves every other pulse, and anyone who is not an engineer, where they are", () => {
    for (const path of paths) {
      expect(fieldPulseRedirect(path, "ops", false), path).toBeNull();
      expect(fieldPulseRedirect(path, "admin", false), path).toBeNull();
      expect(fieldPulseRedirect(path, "none", false), path).toBeNull();
    }
    expect(fieldPulseRedirect("/people", "engineer", false)).toBeNull();
    expect(fieldPulseRedirect("/sales", "engineer", false)).toBeNull();
    expect(fieldPulseRedirect("/service", "engineer", false)).toBeNull();
    expect(fieldPulseRedirect("/settings", "engineer", false)).toBeNull();
  });
});
