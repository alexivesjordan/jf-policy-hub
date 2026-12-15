import { describe, expect, it } from "vitest";
import { duplicateNavIcons, missingNavIcons } from "@/lib/nav-icons";
import { ENGINEER_NAV } from "@/lib/shell-nav";
import { SETTINGS_NAV } from "@/lib/settings-nav";
import { pulseModules } from "@/modules/registry";

describe("sidebar icons", () => {
  it("gives every item in a pulse its own icon", () => {
    for (const pulse of pulseModules) {
      expect(missingNavIcons(pulse.nav), pulse.id).toEqual([]);
      expect(duplicateNavIcons(pulse.nav), pulse.id).toEqual([]);
    }
  });

  it("gives Settings, its children, and the field rail their own icons", () => {
    const settings = [...SETTINGS_NAV, { href: "/settings", label: "Settings" }];
    expect(missingNavIcons(settings)).toEqual([]);
    expect(duplicateNavIcons(settings)).toEqual([]);
    expect(missingNavIcons(ENGINEER_NAV)).toEqual([]);
    expect(duplicateNavIcons(ENGINEER_NAV)).toEqual([]);
  });
});
