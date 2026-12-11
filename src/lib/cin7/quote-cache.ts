import { applyCachedCustoms, attachUncachedProducts, readCin7Sale, type CachedProductCustoms, type Cin7Getter } from "@/lib/cin7/read-sale";
import type { Cin7Quote } from "@/lib/cin7/types";

function asNumber(value: unknown) {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (typeof value === "string" && value.trim() && Number.isFinite(Number(value))) return Number(value);
  return null;
}

/**
 * Rows the daily sync has stored install attributes for.
 * A customs row from before that sync is omitted, so the quote still reads that SKU from Cin7.
 */
export function quoteProductsFromRpc(data: unknown): CachedProductCustoms[] {
  if (!Array.isArray(data)) return [];
  return data.flatMap((row) => {
    if (!row || typeof row !== "object") return [];
    const item = row as Record<string, unknown>;
    const sku = typeof item.sku === "string" ? item.sku.trim() : "";
    if (!sku || item.attributesSyncedAt == null || item.attributesSyncedAt === "") return [];
    return [{
      sku,
      hsCode: typeof item.hsCode === "string" ? item.hsCode : null,
      origin: typeof item.origin === "string" ? item.origin : null,
      netWeightKg: asNumber(item.netWeightKg),
      length: asNumber(item.length),
      width: asNumber(item.width),
      height: asNumber(item.height),
      dimensionUnit: typeof item.dimensionUnit === "string" ? item.dimensionUnit : null,
      category: typeof item.category === "string" ? item.category : null,
      uom: typeof item.uom === "string" ? item.uom : null,
      tilesPerPack: asNumber(item.tilesPerPack),
      weightIgnored: item.weightIgnored === true,
      attributesSynced: true,
    }];
  });
}

/**
 * Sale, sale list, and customer from Cin7. Product attributes come from the local cache.
 * Cin7 is called for a product only when that SKU has no synced attribute row, and only once.
 */
export async function readSaleWithProductCache(
  orderNumberOrId: string,
  get: Cin7Getter,
  loadCache: (skus: string[]) => Promise<CachedProductCustoms[]>,
): Promise<Cin7Quote | null> {
  const quote = await readCin7Sale(orderNumberOrId, get, { skipProducts: true });
  if (!quote) return null;
  const skus = [...new Set(quote.lines.map((line) => line.sku?.trim() || "").filter(Boolean))];
  let rows: CachedProductCustoms[] = [];
  if (skus.length > 0) {
    try {
      rows = await loadCache(skus);
    } catch {
      rows = [];
    }
  }
  const complete = rows.filter((row) => row.attributesSynced === true && row.sku.trim());
  const cached = new Set(complete.map((row) => row.sku));
  const [filled] = await attachUncachedProducts([quote], cached, get);
  return applyCachedCustoms(filled ?? quote, complete);
}
