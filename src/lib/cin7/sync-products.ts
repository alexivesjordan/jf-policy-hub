import "server-only";

import { catalogueFromProduct } from "@/lib/cin7/read-sale";
import { cin7Get } from "@/lib/cin7/transport";

export type SkuSyncRow = {
  sku: string;
  product_name: string;
  cin7_category: string | null;
  cin7_product_id: string | null;
  cin7_uom: string | null;
};

export type ProductCustomsSyncRow = {
  sku: string;
  hs_code: string | null;
  country_of_origin: string | null;
  net_weight_kg: number | null;
  length: number | null;
  width: number | null;
  height: number | null;
  dimension_unit: string | null;
  category: string | null;
  uom: string | null;
  tiles_per_pack: number | null;
  weight_ignored: boolean;
};

type SyncTarget = {
  upsert(rows: SkuSyncRow[]): Promise<void>;
  upsertCustoms?(rows: ProductCustomsSyncRow[]): Promise<void>;
};

const PAGE_SIZE = 500;
const MAX_PAGES = 20;

function record(value: unknown): Record<string, unknown> | null {
  return value !== null && typeof value === "object" && !Array.isArray(value) ? (value as Record<string, unknown>) : null;
}

function text(value: unknown) {
  return typeof value === "string" && value.trim() ? value.trim() : null;
}

/**
 * Page through every product, including deprecated. Does not log payloads.
 * About 4,580 products at 500 per page is 10 GET /product calls, inside the 60/min limit.
 * Customs and install attributes (category, UOM, kilogram weight, dimensions, tiles per pack)
 * are written with the catalogue so a quote does not call Cin7 once per SKU.
 */
export async function syncCin7Products(target: SyncTarget) {
  const accountId = process.env.CIN7_ACCOUNT_ID?.trim() ?? "";
  const applicationKey = process.env.CIN7_APPLICATION_KEY?.trim() ?? "";
  if (!accountId || !applicationKey) {
    return { ok: false as const, message: "Live orders are not connected yet.", products: 0, pages: 0 };
  }

  let page = 1;
  let total = Number.POSITIVE_INFINITY;
  let products = 0;
  let pages = 0;

  while (page <= MAX_PAGES && (page - 1) * PAGE_SIZE < total) {
    const body = await cin7Get({
      accountId,
      applicationKey,
      path: "product",
      query: { Page: String(page), Limit: String(PAGE_SIZE), IncludeDeprecated: "true" },
    });
    pages += 1;
    const root = record(body);
    const list = Array.isArray(root?.Products) ? root.Products : [];
    const reported = root?.Total;
    if (typeof reported === "number" && Number.isFinite(reported)) total = reported;
    const rows: SkuSyncRow[] = [];
    const customs: ProductCustomsSyncRow[] = [];
    for (const item of list) {
      const product = record(item);
      if (!product) continue;
      const sku = text(product.SKU);
      if (!sku) continue;
      const measured = catalogueFromProduct(product);
      rows.push({
        sku,
        product_name: text(product.Name) ?? sku,
        cin7_category: measured.category,
        cin7_product_id: text(product.ID),
        cin7_uom: measured.uom,
      });
      customs.push({
        sku,
        hs_code: measured.hsCode,
        country_of_origin: measured.originCountry,
        net_weight_kg: measured.netWeightKg,
        length: measured.length,
        width: measured.width,
        height: measured.height,
        dimension_unit: measured.dimensionUnit,
        category: measured.category,
        uom: measured.uom,
        tiles_per_pack: measured.tilesPerPack,
        weight_ignored: measured.weightIgnored,
      });
    }
    if (rows.length > 0) {
      for (let index = 0; index < rows.length; index += 200) {
        await target.upsert(rows.slice(index, index + 200));
        if (target.upsertCustoms) await target.upsertCustoms(customs.slice(index, index + 200));
      }
    }
    products += rows.length;
    if (list.length === 0) break;
    page += 1;
  }

  return {
    ok: true as const,
    message: `Synced ${products} products in ${pages} pages.`,
    products,
    pages,
  };
}
