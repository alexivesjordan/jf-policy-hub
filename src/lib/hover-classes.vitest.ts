import { describe, expect, it } from "vitest";
import { choiceOffClass, choiceOnClass, classHasHover, suggestedHover } from "@/lib/hover-classes";

describe("hover class guard", () => {
  it("accepts a utility or an existing hover variant", () => {
    expect(classHasHover("hover-row border-b")).toBe(true);
    expect(classHasHover("font-semibold hover:underline")).toBe(true);
    expect(classHasHover("font-semibold text-ink")).toBe(false);
  });

  it("keeps a selected choice on the tab hover and an idle choice on the same utility", () => {
    expect(classHasHover(choiceOnClass)).toBe(true);
    expect(classHasHover(choiceOffClass)).toBe(true);
    expect(choiceOnClass).toContain("bg-primary");
    expect(choiceOffClass).not.toContain("bg-primary");
  });

  it("picks a utility from the element shape", () => {
    expect(suggestedHover("Link", "font-semibold underline")).toBe("hover-link");
    expect(suggestedHover("Link", "inline-flex rounded-full border")).toBe("hover-chip");
    expect(suggestedHover("Link", "block rounded-3xl border bg-card")).toBe("hover-card");
    expect(suggestedHover("tr", "")).toBe("hover-row");
    expect(suggestedHover("button", "px-3")).toBe("hover-surface");
  });
});
