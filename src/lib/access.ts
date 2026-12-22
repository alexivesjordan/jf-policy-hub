import type { Profile } from "@/lib/types";
import { isWorkspaceFullAccess, type GrantModuleId } from "@/lib/pulse-grants";
import { allows, type AccessLevel } from "@/lib/workspace-access";

export const COMPANY_DOMAIN = "jordanfitness.com";
export const BOOTSTRAP_ADMIN_EMAIL = "alex.ives@jordanfitness.com";

export function normaliseEmail(value: string) {
  return value.trim().toLowerCase();
}

export function isCompanyEmail(email: string) {
  return new RegExp(`^[^@\\s]+@${COMPANY_DOMAIN.replace(".", "\\.")}$`).test(normaliseEmail(email));
}

export function safeNextPath(value: string | null | undefined, fallback = "/") {
  if (!value || !value.startsWith("/") || value.startsWith("//") || value.startsWith("/\\")) {
    return fallback;
  }
  return value;
}

type AccessModule = GrantModuleId;

/** Per-pulse grant. Owner and admin can do everything. A missing grant is no access. */
export function moduleAllows(profile: Profile, moduleId: AccessModule, need: "view" | "edit") {
  if (!profile.access_granted || !profile.is_active) return false;
  if (isWorkspaceFullAccess(profile)) return true;
  const level = profile.levels?.[moduleId] as AccessLevel | undefined;
  return allows(level, need);
}

export function canUsePeople(profile: Profile) {
  return moduleAllows(profile, "people", "view");
}

/** Where to send this session, or null when they may use Pulse People. */
export function accessRedirect(profile: Profile | null) {
  if (!profile) return "/login";
  if (!profile.access_granted) return "/no-access";
  if (!profile.is_active) return "/account-inactive";
  if (!canUsePeople(profile)) return "/no-access";
  return null;
}

export function canUseOperations(profile: Profile) {
  return moduleAllows(profile, "operations", "view");
}

export function canUseService(profile: Profile) {
  return moduleAllows(profile, "service", "view");
}

export function canUseLogistics(profile: Profile) {
  return moduleAllows(profile, "logistics", "view");
}

export function canUseFabrications(profile: Profile) {
  return moduleAllows(profile, "fabrications", "view");
}

/** Logistics page gate. View and edit may open it. None may not. Crew class is not an input. */
export function logisticsRouteRedirect(profile: Profile | null) {
  if (!profile) return "/login";
  if (!profile.access_granted) return "/no-access";
  if (!profile.is_active) return "/account-inactive";
  if (!canUseLogistics(profile)) return "/no-access";
  return null;
}

/**
 * Field engineers without an Operations grant stay on the field home.
 * Logistics is not sent there: the Logistics grant is the only gate.
 * Other pulses are not redirected here.
 */
export function fieldPulseRedirect(path: string, fieldRole: string | null | undefined, operationsView: boolean) {
  if (fieldRole !== "engineer") return null;
  if (path.startsWith("/operations") && !path.startsWith("/operations/documents") && !operationsView) return "/field";
  return null;
}

export function canAdminOperations(profile: Profile) {
  return isWorkspaceFullAccess(profile) || profile.levels?.operations === "admin";
}

export function canUseSales(profile: Profile) {
  return moduleAllows(profile, "sales", "view");
}

export function canManageWorkspace(profile: Profile) {
  return profile.role === "admin" || profile.workspace_role === "owner" || profile.workspace_role === "admin";
}

/** Signed-in people who are not workspace admins. The no-access page stays put for this reason. */
export const WORKSPACE_DENIAL_PATH = "/no-access?reason=workspace";

export function workspaceDenialRedirect(profile: Profile | null) {
  if (!profile) return "/login";
  if (!profile.access_granted) return "/no-access";
  if (!profile.is_active) return "/account-inactive";
  if (!canManageWorkspace(profile)) return WORKSPACE_DENIAL_PATH;
  return null;
}

/** Approve or reject a policy suggestion. A flag, not a role. Owners can always review. */
export function canReviewSuggestions(profile: Profile) {
  if (!profile.access_granted || !profile.is_active) return false;
  if (profile.workspace_role === "owner") return true;
  return profile.can_review === true;
}

/** Home screen when any pulse is granted. People routes still use accessRedirect. */
export function homeRedirect(profile: Profile | null) {
  if (!profile) return "/login";
  if (!profile.access_granted) return "/no-access";
  if (!profile.is_active) return "/account-inactive";
  if (canUsePeople(profile) || canUseOperations(profile) || canUseSales(profile) || canUseService(profile) || canUseLogistics(profile) || canUseFabrications(profile)) return null;
  return "/no-access";
}
