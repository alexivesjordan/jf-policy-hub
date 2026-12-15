import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { moduleAllows } from "@/lib/access";
import {
  crewOrderForName,
  defaultPrimaryCrew,
  grantsFromEffective,
  normaliseStoredLevel,
  pulseAllows,
  teamMemberTypeForName,
} from "@/lib/pulse-grants";
import type { Profile } from "@/lib/types";

function profile(partial: Partial<Profile>): Profile {
  return {
    id: "1",
    email: "a@jordanfitness.com",
    full_name: "A",
    role: "staff",
    is_active: true,
    access_granted: true,
    last_sign_in_at: null,
    created_at: "",
    updated_at: "",
    workspace_role: "member",
    ...partial,
  };
}

describe("pulse grant enforcement", () => {
  it("denies a pulse when no grant is stored", () => {
    const member = profile({ levels: {} });
    expect(moduleAllows(member, "sales", "view")).toBe(false);
    expect(moduleAllows(member, "operations", "edit")).toBe(false);
    expect(pulseAllows(member, "logistics", "view")).toBe(false);
  });

  it("treats view as read-only and edit as full use", () => {
    const member = profile({ levels: { operations: "view", sales: "edit", service: "none" } });
    expect(moduleAllows(member, "operations", "view")).toBe(true);
    expect(moduleAllows(member, "operations", "edit")).toBe(false);
    expect(moduleAllows(member, "sales", "edit")).toBe(true);
    expect(moduleAllows(member, "service", "view")).toBe(false);
  });

  it("lets an owner or admin through every pulse and blocks an inactive account", () => {
    const owner = profile({ workspace_role: "owner", levels: { sales: "none", operations: "none" } });
    const admin = profile({ workspace_role: "admin", levels: { people: "none" } });
    expect(moduleAllows(owner, "finance", "edit")).toBe(true);
    expect(moduleAllows(admin, "logistics", "edit")).toBe(true);
    expect(moduleAllows(profile({ workspace_role: "owner", is_active: false }), "sales", "view")).toBe(false);
    expect(moduleAllows(profile({ access_granted: false, levels: { sales: "edit" } }), "sales", "view")).toBe(false);
  });

  it("does not open Sales just because Operations is granted", () => {
    const member = profile({ levels: { operations: "edit", sales: "none" } });
    expect(moduleAllows(member, "sales", "view")).toBe(false);
  });
});

describe("existing access mapping", () => {
  it("maps the named engineers and nobody else", () => {
    expect(teamMemberTypeForName("Lewis Beale")).toBe("primary_field_engineer");
    expect(teamMemberTypeForName("christian  brown")).toBe("primary_field_engineer");
    expect(teamMemberTypeForName("Peter Stirling")).toBe("secondary_field_engineer");
    expect(teamMemberTypeForName("Ben Coe")).toBe("secondary_field_engineer");
    expect(teamMemberTypeForName("Peter Else")).toBe("not_field_engineer");
    expect(teamMemberTypeForName("Alex Ives")).toBe("not_field_engineer");
    expect(crewOrderForName("Lewis Beale")).toBe(1);
    expect(crewOrderForName("Christian Brown")).toBe(2);
    expect(crewOrderForName("Ben Coe")).toBeNull();
  });

  it("stores admin as edit, keeps owner edit everywhere, and keeps a Sales view when Operations already opened it", () => {
    expect(normaliseStoredLevel("admin")).toBe("edit");
    expect(normaliseStoredLevel("nope")).toBe("none");
    expect(grantsFromEffective({
      workspaceRole: "owner",
      role: "admin",
      levels: { sales: "none", finance: "none" },
    }).finance).toBe("edit");
    const preserved = grantsFromEffective({
      workspaceRole: "member",
      role: "staff",
      levels: { operations: "edit", sales: "none", people: "view" },
    });
    expect(preserved.operations).toBe("edit");
    expect(preserved.sales).toBe("view");
    expect(preserved.people).toBe("view");
    expect(preserved.logistics).toBe("none");
    expect(grantsFromEffective({
      workspaceRole: "member",
      role: "staff",
      levels: { operations: "view", sales: "edit" },
    }).sales).toBe("edit");
  });

  it("writes those rules into the migration", () => {
    const sql = readFileSync(path.join(process.cwd(), "supabase/migrations/20261215143000_pulse_person_grants.sql"), "utf8");
    expect(sql).toContain("lewis beale");
    expect(sql).toContain("christian brown");
    expect(sql).toContain("peter stirling");
    expect(sql).toContain("ben coe");
    expect(sql).toContain("primary_field_engineer");
    expect(sql).toContain("secondary_field_engineer");
    expect(sql).toContain("not_field_engineer");
    expect(sql).not.toMatch(/named_installer\s*\(\s*'lewis'/);
  });
});

describe("crew defaults", () => {
  const lewis = { id: "lewis", crewOrder: 1, free: true };
  const christian = { id: "christian", crewOrder: 2, free: true };
  const later = { id: "later", crewOrder: 3, free: true };

  it("uses the first free primary for one person and the first two for two", () => {
    expect(defaultPrimaryCrew([christian, lewis], 1)).toEqual(["lewis"]);
    expect(defaultPrimaryCrew([later, christian, lewis], 2)).toEqual(["lewis", "christian"]);
  });

  it("skips a busy primary and never adds a secondary", () => {
    expect(defaultPrimaryCrew([{ ...lewis, free: false }, christian], 1)).toEqual(["christian"]);
    expect(defaultPrimaryCrew([lewis, christian], 2)).toEqual(["lewis", "christian"]);
    expect(defaultPrimaryCrew([], 2)).toEqual([]);
  });
});
