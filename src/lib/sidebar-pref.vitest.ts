import { describe, expect, it } from "vitest";
import { personInitials, readSidebarMode, SIDEBAR_KEY, sidebarStorageKey, writeSidebarMode } from "@/lib/sidebar-pref";

function memory() {
  const values = new Map<string, string>();
  return {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => {
      values.set(key, value);
    },
  };
}

describe("sidebar preference", () => {
  it("starts expanded and lets a person's value beat the shared key", () => {
    const storage = memory();
    expect(readSidebarMode(storage, "user-a")).toBe("expanded");
    storage.setItem(SIDEBAR_KEY, "collapsed");
    expect(readSidebarMode(storage, "user-a")).toBe("collapsed");
    storage.setItem(sidebarStorageKey("user-a"), "expanded");
    expect(readSidebarMode(storage, "user-a")).toBe("expanded");
    expect(readSidebarMode(storage, "user-b")).toBe("collapsed");
  });

  it("writes the person key and the boot key together", () => {
    const storage = memory();
    writeSidebarMode(storage, "user-a", "collapsed");
    expect(storage.getItem(sidebarStorageKey("user-a"))).toBe("collapsed");
    expect(storage.getItem(SIDEBAR_KEY)).toBe("collapsed");
  });

  it("builds initials from a name, then an email", () => {
    expect(personInitials("Alex Ives", "alex.ives@jordanfitness.com")).toBe("AI");
    expect(personInitials("Alex", "alex.ives@jordanfitness.com")).toBe("AL");
    expect(personInitials("", "alex.ives@jordanfitness.com")).toBe("A");
    expect(personInitials("", "123")).toBe("?");
  });
});
