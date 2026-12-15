import { describe, expect, it } from "vitest";
import { bookedQuoteHref, quoteAfterBooking } from "@/features/sales/quote-booking";
import type { QuoteListRow } from "@/features/sales/quote-list";
import { bookingRefusalMessage } from "@/lib/errors";

const quote: QuoteListRow = {
  id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
  orderNumber: "SO-1001",
  customerName: "North Gym",
  orderValue: 12000,
  installPrice: 1800,
  orderWeight: 240,
  createdAt: "2026-11-02T10:00:00.000Z",
  status: "quoted",
  assigneeId: "11111111-1111-4111-8111-111111111111",
  assigneeName: "Nik",
  installId: null,
  kind: "install",
  source: "install",
};

describe("booking conversion", () => {
  it("turns the same quote into a scheduled install", () => {
    const installId = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
    const next = quoteAfterBooking(quote, { installId, status: "form_sent" });
    expect(next.id).toBe(quote.id);
    expect(next.status).toBe("form_sent");
    expect(next.installId).toBe(installId);
    expect(bookedQuoteHref(quote, { installId, status: "form_sent" })).toBe(`/sales/installs/${installId}`);
  });

  it("keeps a four-day job as requested", () => {
    const next = quoteAfterBooking(quote, { installId: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb", status: "requested" });
    expect(next.status).toBe("requested");
    expect(bookedQuoteHref(quote, { installId: next.installId!, status: "requested" })).toBe(`/sales/installs/${next.installId}`);
  });

  it("shows the database reason a booking was refused", () => {
    expect(bookingRefusalMessage({ message: "app: Choose a weekday start date." }, "Could not book that install.")).toBe(
      "Choose a weekday start date.",
    );
    expect(bookingRefusalMessage(
      { message: "there is no unique or exclusion constraint matching the ON CONFLICT specification" },
      "Could not book that install.",
    )).toBe("there is no unique or exclusion constraint matching the ON CONFLICT specification");
    expect(bookingRefusalMessage({ message: "duplicate key value violates unique constraint \"installs_quote_id_key\"" }, "Could not book that install.")).toBe(
      "This quote has changed. Reload the order.",
    );
    expect(bookingRefusalMessage({ message: "" }, "Could not book that install.")).toBe("Could not book that install.");
  });
});
