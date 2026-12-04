import { installOrderKey } from "@/lib/installs/order-guard";

export type RecentQuote = {
  id: string;
  orderNumber: string;
  customerName: string;
  installPrice: number | null;
  booked: boolean;
  updatedAt: string;
};

/** Newest quote per order. The database already does this; the page keeps the same rule. */
export function collapseRecentQuotes(rows: RecentQuote[]) {
  const best = new Map<string, RecentQuote>();
  for (const row of rows) {
    const key = installOrderKey(row.orderNumber) ?? row.id;
    const previous = best.get(key);
    if (!previous || row.updatedAt > previous.updatedAt) best.set(key, row);
  }
  return [...best.values()].sort((left, right) => right.updatedAt.localeCompare(left.updatedAt));
}
