import "server-only";

import { collapseRecentQuotes, type RecentQuote } from "@/lib/installs/recent-quotes";
import { createClient } from "@/lib/supabase/server";

export async function loadRecentQuotes(): Promise<{ rows: RecentQuote[]; error: string | null }> {
  const supabase = await createClient();
  const loaded = await supabase.rpc("install_recent_quotes");
  if (loaded.error) return { rows: [], error: "Recent quotes are not available yet." };
  const rows = Array.isArray(loaded.data) ? loaded.data.flatMap(quoteFrom) : [];
  return { rows: collapseRecentQuotes(rows), error: null };
}

function quoteFrom(value: unknown): RecentQuote[] {
  if (!value || typeof value !== "object") return [];
  const row = value as Record<string, unknown>;
  const id = String(row.id ?? "");
  const orderNumber = String(row.orderNumber ?? "").trim();
  if (!id || !orderNumber) return [];
  const price = row.installPrice == null || row.installPrice === "" ? null : Number(row.installPrice);
  return [{
    id,
    orderNumber,
    customerName: String(row.customerName ?? ""),
    installPrice: price != null && Number.isFinite(price) ? price : null,
    booked: row.booked === true,
    updatedAt: String(row.updatedAt ?? ""),
  }];
}
