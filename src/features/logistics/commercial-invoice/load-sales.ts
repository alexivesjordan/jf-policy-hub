import { applyCachedCustoms, attachUncachedProducts, readCin7Sale, type CachedProductCustoms, type Cin7Getter } from "@/lib/cin7/read-sale";
import type { Cin7Quote } from "@/lib/cin7/types";

async function mapLimited<T, R>(items: T[], limit: number, fn: (item: T) => Promise<R>) {
  const out = new Array<R>(items.length);
  let cursor = 0;
  async function worker() {
    for (;;) {
      const index = cursor;
      cursor += 1;
      if (index >= items.length) return;
      out[index] = await fn(items[index]!);
    }
  }
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, () => worker()));
  return out;
}

/**
 * Sale, sale list, and customer only. One customer card is read once per request.
 * Product customs are not read from Cin7 here.
 */
export async function readSalesSkippingProducts(numbers: string[], get: Cin7Getter) {
  const customers = new Map<string, Promise<Record<string, unknown> | null>>();
  return mapLimited(numbers, 3, (number) => readCin7Sale(number, get, { customers, skipProducts: true }));
}

/** Local customs win. Cin7 is called only for a SKU that has no cache row, and only once. */
export async function withLocalCustoms(quotes: Cin7Quote[], customs: CachedProductCustoms[], get: Cin7Getter) {
  const cached = new Set(customs.map((row) => row.sku));
  const filled = await attachUncachedProducts(quotes, cached, get);
  return filled.map((quote) => applyCachedCustoms(quote, customs));
}
