import { boardColumn } from "@/lib/installs/status";
import { quoteListHref, type QuoteListRow } from "@/features/sales/quote-list";

/** The same quote row becomes the scheduled install. Status moves on; the id stays. */
export function quoteAfterBooking(
  row: QuoteListRow,
  booking: { installId: string; status: string },
): QuoteListRow {
  const status = boardColumn(booking.status);
  return {
    ...row,
    installId: booking.installId,
    status,
  };
}

export function bookedQuoteHref(row: QuoteListRow, booking: { installId: string; status: string }) {
  return quoteListHref(quoteAfterBooking(row, booking));
}
