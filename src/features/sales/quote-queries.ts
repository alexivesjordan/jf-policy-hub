import "server-only";

import { cin7IsConnected, getCin7Client } from "@/lib/cin7/client";
import type { FitKitQuote } from "@/lib/pricer/rate-card";
import { serviceReconcileFromCin7 } from "@/lib/quotes/ingest";
import { orderWeightKg } from "@/lib/subcontractors/quote-kit";
import { createClient } from "@/lib/supabase/server";
import { quoteFactsMissing, quoteFromBoard, type QuoteListRow } from "@/features/sales/quote-list";

export async function loadQuoteBoard(): Promise<{ rows: QuoteListRow[]; error: string | null }> {
  const supabase = await createClient();
  const loaded = await supabase.rpc("sales_quote_board");
  if (loaded.error) return { rows: [], error: "Quotes could not be loaded." };
  const rows = Array.isArray(loaded.data)
    ? loaded.data.flatMap((item) => {
        const row = quoteFromBoard(item);
        return row ? [row] : [];
      })
    : [];
  return { rows: await fillQuoteFacts(rows), error: null };
}

async function fillQuoteFacts(rows: QuoteListRow[]) {
  if (!cin7IsConnected()) return rows;
  const pending = rows.filter((row) => row.source === "install" && quoteFactsMissing(row)).slice(0, 12);
  if (pending.length === 0) return rows;
  const supabase = await createClient();
  const next = new Map(rows.map((row) => [row.id, row]));
  for (const row of pending) {
    try {
      const quote = await getCin7Client().getQuote(row.orderNumber);
      if (!quote) continue;
      const orderValue = row.orderValue ?? serviceReconcileFromCin7(quote).goodsNet;
      const orderWeight = row.orderWeight ?? orderWeightKg(quote.lines.map((line) => ({
        sku: line.sku,
        qty: line.qty,
        description: line.productName,
        unitWeightKg: line.unitWeightKg ?? null,
      })));
      const name = row.customerName.trim() ? null : quote.customerName.trim() || null;
      const value = row.orderValue == null ? orderValue : null;
      const weight = row.orderWeight == null ? orderWeight : null;
      if (name == null && value == null && weight == null) continue;
      const saved = await supabase.rpc("sales_quote_fill_facts", {
        p_id: row.id,
        p_name: name,
        p_value: value,
        p_weight: weight,
      });
      if (saved.error) continue;
      next.set(row.id, {
        ...row,
        customerName: name ?? row.customerName,
        orderValue: row.orderValue ?? orderValue,
        orderWeight: row.orderWeight ?? orderWeight,
      });
    } catch {
      continue;
    }
  }
  return rows.map((row) => next.get(row.id) ?? row);
}

export type QuoteDetail = {
  id: string;
  orderNumber: string;
  customerName: string;
  orderValue: number | null;
  installPrice: number | null;
  orderWeight: number | null;
  createdAt: string;
  status: string;
  assigneeName: string;
  installId: string | null;
  kind: "install" | "ppm" | "combined";
  access: unknown;
  warranty: Record<string, number | null> | null;
  serviceSites: { name: string; prices: Record<string, number | null> }[];
  contactEmail: string | null;
  installDays: number;
  localSite: boolean;
  siteAddress: string;
  postcode: string;
  quoteMode: "in_house" | "subcontractor";
  lines: { sku: string; description: string; qty: number; category: string | null; unitWeightKg: number | null }[];
  rateCard: FitKitQuote | null;
  canBook: boolean;
  canDelete: boolean;
};

export async function loadQuoteDetail(id: string): Promise<QuoteDetail | null> {
  const supabase = await createClient();
  const loaded = await supabase.rpc("sales_quote_read", { p_id: id });
  if (loaded.error || !loaded.data || typeof loaded.data !== "object") return null;
  return detailFrom(loaded.data);
}

function quoteLines(value: unknown): QuoteDetail["lines"] {
  if (!Array.isArray(value)) return [];
  return value.flatMap((item) => {
    if (!item || typeof item !== "object") return [];
    const line = item as Record<string, unknown>;
    const qty = Number(line.qty);
    const description = String(line.description ?? line.productName ?? "").trim();
    if (!description || !Number.isFinite(qty)) return [];
    const weight = line.unitWeightKg == null ? null : Number(line.unitWeightKg);
    return [{
      sku: String(line.sku ?? ""),
      description,
      qty,
      category: line.category == null ? null : String(line.category),
      unitWeightKg: weight != null && Number.isFinite(weight) ? weight : null,
    }];
  });
}

function rateCardFrom(value: unknown): FitKitQuote | null {
  if (!value || typeof value !== "object") return null;
  const row = value as FitKitQuote;
  if (typeof row.total !== "number" || !Array.isArray(row.groups) || !Array.isArray(row.extras)) return null;
  return row;
}

function detailFrom(value: unknown): QuoteDetail | null {
  if (!value || typeof value !== "object") return null;
  const row = value as Record<string, unknown>;
  const id = String(row.id ?? "");
  if (!id) return null;
  const number = (item: unknown) => {
    if (item == null || item === "") return null;
    const parsed = Number(item);
    return Number.isFinite(parsed) ? parsed : null;
  };
  const kind = row.kind === "ppm" || row.kind === "combined" ? row.kind : "install";
  const service = row.service && typeof row.service === "object" ? row.service as { sites?: unknown } : null;
  const sites = Array.isArray(service?.sites) ? service.sites.flatMap((site) => {
    if (!site || typeof site !== "object") return [];
    const item = site as { name?: unknown; prices?: unknown };
    const prices = item.prices && typeof item.prices === "object" ? item.prices as Record<string, unknown> : {};
    return [{
      name: String(item.name ?? "Site"),
      prices: {
        annualPm: number(prices.annualPm),
        twiceYearlyPm: number(prices.twiceYearlyPm),
        extendedWarrantyOneOff: number(prices.extendedWarrantyOneOff),
        annualBundleYear1: number(prices.annualBundleYear1),
        twiceBundleYear1: number(prices.twiceBundleYear1),
      },
    }];
  }) : [];
  const warranty = row.warranty && typeof row.warranty === "object" ? row.warranty as Record<string, unknown> : null;
  return {
    id,
    orderNumber: String(row.orderNumber ?? ""),
    customerName: String(row.customerName ?? ""),
    orderValue: number(row.orderValue),
    installPrice: number(row.installPrice),
    orderWeight: number(row.orderWeight),
    createdAt: String(row.createdAt ?? ""),
    status: String(row.status ?? "quoted"),
    assigneeName: String(row.assigneeName ?? ""),
    installId: typeof row.installId === "string" && row.installId ? row.installId : null,
    kind,
    access: row.access,
    warranty: warranty
      ? {
          annual: number(warranty.annual),
          twice: number(warranty.twice),
          extension: number(warranty.extension),
          annualBundle: number(warranty.annualBundle),
          twiceBundle: number(warranty.twiceBundle),
        }
      : null,
    serviceSites: sites,
    contactEmail: typeof row.contactEmail === "string" && row.contactEmail ? row.contactEmail : null,
    installDays: Math.max(1, Number(row.installDays) || 1),
    localSite: row.localSite === true,
    siteAddress: typeof row.siteAddress === "string" ? row.siteAddress : "",
    postcode: typeof row.postcode === "string" ? row.postcode : "",
    quoteMode: row.quoteMode === "subcontractor" ? "subcontractor" : "in_house",
    lines: quoteLines(row.lines),
    rateCard: rateCardFrom(row.rateCard),
    canBook: row.canBook === true,
    canDelete: row.canDelete === true,
  };
}
