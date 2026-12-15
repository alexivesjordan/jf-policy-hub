export const SIDEBAR_KEY = "pulse-sidebar";

export type SidebarMode = "expanded" | "collapsed";

export function sidebarStorageKey(userId: string) {
  return `${SIDEBAR_KEY}:${userId}`;
}

function mode(value: string | null): SidebarMode | null {
  if (value === "collapsed" || value === "expanded") return value;
  return null;
}

/** Per-person value wins. The shared key is what the boot script can read before React. */
export function readSidebarMode(storage: Pick<Storage, "getItem">, userId: string): SidebarMode {
  return mode(storage.getItem(sidebarStorageKey(userId))) ?? mode(storage.getItem(SIDEBAR_KEY)) ?? "expanded";
}

export function writeSidebarMode(storage: Pick<Storage, "setItem">, userId: string, next: SidebarMode) {
  storage.setItem(sidebarStorageKey(userId), next);
  storage.setItem(SIDEBAR_KEY, next);
}

export function personInitials(name: string, email: string) {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length >= 2) {
    const first = parts[0]?.replace(/[^A-Za-z]/g, "")[0] ?? "";
    const last = parts[parts.length - 1]?.replace(/[^A-Za-z]/g, "")[0] ?? "";
    const letters = `${first}${last}`.toUpperCase();
    if (letters) return letters;
  }
  if (parts.length === 1) {
    const token = parts[0]?.replace(/[^A-Za-z0-9]/g, "") ?? "";
    if (token) return token.slice(0, 2).toUpperCase();
  }
  const letter = email.replace(/[^A-Za-z]/g, "")[0];
  return letter ? letter.toUpperCase() : "?";
}
