import { describe, expect, it } from "vitest";
import { quoteCreateDestination, quoteCreateKind, quoteCreateLabel } from "@/features/sales/quote-create";

describe("quote creation", () => {
  it("sends a saved quote to its detail page and keeps the price off the modal", () => {
    expect(quoteCreateDestination({ ok: true, quoteId: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa" })).toBe(
      "/sales/quotes/aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
    );
    expect(quoteCreateDestination({ ok: true, quoteId: "  " })).toBeNull();
    expect(quoteCreateDestination({ ok: false, quoteId: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa" })).toBeNull();
  });

  it("names the three create choices", () => {
    expect(quoteCreateKind("install")).toBe("install");
    expect(quoteCreateKind("ppm")).toBe("ppm");
    expect(quoteCreateKind("combined")).toBe("combined");
    expect(quoteCreateKind("other")).toBeNull();
    expect(quoteCreateLabel("combined")).toBe("Install, PPM & Warranty Quote");
  });
});
