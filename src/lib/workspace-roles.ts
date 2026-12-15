export const WORKSPACE_ROLE_OPTIONS = [
  ["owner", "Owner"],
  ["admin", "Admin"],
  ["manager", "Manager"],
  ["member", "Member"],
  ["guest", "Guest"],
] as const;

export type AssignableWorkspaceRole = (typeof WORKSPACE_ROLE_OPTIONS)[number][0];

/** Manager and member have a line manager. The role does not change pulse grants. */
export function roleNeedsManager(role: string) {
  return role === "manager" || role === "member";
}

/** Why an owner cannot delete this person, or null when Delete user can be offered. */
export function deleteUnavailableReason(input: { viewerIsOwner: boolean; isSelf: boolean; lastOwner: boolean }) {
  if (!input.viewerIsOwner) return null;
  if (input.isSelf) return "You cannot delete yourself.";
  if (input.lastOwner) return "The last owner cannot be removed.";
  return null;
}
