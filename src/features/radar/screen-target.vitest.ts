import { describe, expect, it } from "vitest";
import { assertTestSupabaseUrl } from "@/features/radar/screen-target";
import { screenHidden } from "@/features/radar/screen-state";

describe("radar screening target", () => {
  it("accepts TEST and refuses production or any other project", () => {
    expect(assertTestSupabaseUrl("https://jqdhkrlopmgbwbjebgxy.supabase.co")).toContain("jqdhkrlopmgbwbjebgxy");
    expect(() => assertTestSupabaseUrl("https://betcmpiriodyqvwgnoip.supabase.co")).toThrow(/production/i);
    expect(() => assertTestSupabaseUrl("https://example.supabase.co")).toThrow(/TEST/i);
    expect(() => assertTestSupabaseUrl("  ")).toThrow(/not set/i);
  });

  it("hides a model rejection unless someone restored it", () => {
    expect(screenHidden({ screen_status: "not_screened" })).toBe(false);
    expect(screenHidden({ screen_status: "relevant" })).toBe(false);
    expect(screenHidden({ screen_status: "rejected" })).toBe(true);
    expect(screenHidden({ screen_status: "rejected", screen_override: "restored" })).toBe(false);
    expect(screenHidden({ screen_status: "relevant", screen_override: "rejected" })).toBe(true);
  });
});
