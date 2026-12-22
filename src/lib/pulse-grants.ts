import { allows, type AccessLevel } from "@/lib/workspace-access";
import type { Profile } from "@/lib/types";

export const TEAM_MEMBER_TYPES = ["primary_field_engineer", "secondary_field_engineer", "not_field_engineer"] as const;
export type TeamMemberType = (typeof TEAM_MEMBER_TYPES)[number];

export const GRANT_CHOICES = [
  ["none", "No access"],
  ["view", "View"],
  ["edit", "Edit"],
] as const;

/** Registry pulses that can be granted. Policies stay under People. */
export const GRANT_MODULE_IDS = ["people", "service", "supply", "operations", "sales", "finance", "logistics", "fabrications"] as const;
export type GrantModuleId = (typeof GRANT_MODULE_IDS)[number];

const PRIMARY_NAMES = new Set(["lewis beale", "christian brown"]);
const SECONDARY_NAMES = new Set(["peter stirling", "ben coe"]);

export function normalisePersonName(value: string) {
  return value.trim().replace(/\s+/g, " ").toLowerCase();
}

/** Named crew on the day this shipped. Everyone else is not a field engineer. */
export function teamMemberTypeForName(name: string): TeamMemberType {
  const normalised = normalisePersonName(name);
  if (PRIMARY_NAMES.has(normalised)) return "primary_field_engineer";
  if (SECONDARY_NAMES.has(normalised)) return "secondary_field_engineer";
  return "not_field_engineer";
}

/** Lower numbers are offered first on a one-person job. Lewis is 1, Christian is 2. */
export function crewOrderForName(name: string): number | null {
  const normalised = normalisePersonName(name);
  if (normalised === "lewis beale") return 1;
  if (normalised === "christian brown") return 2;
  return null;
}

export function normaliseStoredLevel(level: string | null | undefined): AccessLevel {
  if (level === "edit" || level === "admin") return "edit";
  if (level === "view") return "view";
  return "none";
}

export function isWorkspaceFullAccess(profile: { workspace_role?: string | null; role?: string | null }) {
  return profile.workspace_role === "owner" || profile.workspace_role === "admin" || profile.role === "admin";
}

/**
 * Snapshot of what someone can do today, stored as direct grants.
 * Owner and admin keep edit on every pulse.
 * Sales view is kept when Operations already opened Sales in the app, without adding a write they did not have.
 */
export function grantsFromEffective(input: {
  workspaceRole?: string | null;
  role?: string | null;
  levels: Partial<Record<string, string | null>>;
}): Record<GrantModuleId, AccessLevel> {
  const full = isWorkspaceFullAccess({ workspace_role: input.workspaceRole, role: input.role });
  const grants = Object.fromEntries(
    GRANT_MODULE_IDS.map((moduleId) => [moduleId, full ? "edit" : normaliseStoredLevel(input.levels[moduleId])]),
  ) as Record<GrantModuleId, AccessLevel>;
  if (!full && grants.sales === "none" && (grants.operations === "view" || grants.operations === "edit")) {
    grants.sales = "view";
  }
  return grants;
}

export function parseTeamMemberType(value: string): TeamMemberType | null {
  return (TEAM_MEMBER_TYPES as readonly string[]).includes(value) ? (value as TeamMemberType) : null;
}

export function grantsFromLevels(levels: Record<string, string>): Record<GrantModuleId, AccessLevel> {
  return Object.fromEntries(
    GRANT_MODULE_IDS.map((moduleId) => [moduleId, normaliseStoredLevel(levels[moduleId])]),
  ) as Record<GrantModuleId, AccessLevel>;
}

export type CrewCandidate = { id: string; crewOrder: number | null; free: boolean };

/** Free primary field engineers, preferred order first. Secondaries are never included. */
export function defaultPrimaryCrew(primaries: CrewCandidate[], crewSize: number): string[] {
  const need = Math.max(crewSize || 1, 1);
  return [...primaries]
    .filter((person) => person.free)
    .sort((left, right) => (left.crewOrder ?? 9999) - (right.crewOrder ?? 9999) || left.id.localeCompare(right.id))
    .slice(0, need)
    .map((person) => person.id);
}

export function pulseAllows(profile: Profile, moduleId: GrantModuleId, need: "view" | "edit") {
  if (!profile.access_granted || !profile.is_active) return false;
  if (isWorkspaceFullAccess(profile)) return true;
  return allows(profile.levels?.[moduleId], need);
}
