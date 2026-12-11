import { describe, expect, it } from "vitest";
import { catalogueFromProduct, type CachedProductCustoms, type Cin7Getter } from "@/lib/cin7/read-sale";
import { quoteProductsFromRpc, readSaleWithProductCache } from "@/lib/cin7/quote-cache";

const saleId = "11111111-1111-4111-8111-111111111111";
const customerId = "22222222-2222-4222-8222-222222222222";

function productId(index: number) {
  return `33333333-3333-4333-8333-${String(index).padStart(12, "0")}`;
}

function saleBody(lines: { sku: string; productId: string }[]) {
  const net = lines.length * 10;
  return {
    ID: saleId,
    Customer: "Shark Fitness",
    CustomerID: customerId,
    Currency: "GBP",
    BillingAddress: { Line1: "1 Road", City: "Lynn", Country: "United Kingdom" },
    ShippingAddress: { Line1: "1 Road", City: "Lynn", Country: "United Kingdom", Postcode: "PE30 1AA" },
    Order: {
      SaleOrderNumber: "SO-10000",
      Lines: lines.map((line, index) => ({
        ID: `line-${index}`,
        ProductID: line.productId,
        SKU: line.sku,
        Name: line.sku,
        Quantity: 1,
        Price: 10,
        Tax: 0,
        Total: 10,
      })),
      TotalBeforeTax: net,
      Tax: 0,
      Total: net,
    },
  };
}

function cached(sku: string, extra: Partial<CachedProductCustoms> = {}): CachedProductCustoms {
  return {
    sku,
    hsCode: "9506919000",
    origin: "CN",
    netWeightKg: 12,
    length: 50,
    width: 50,
    height: 1,
    dimensionUnit: "cm",
    category: "Gym Flooring",
    uom: "Pack",
    tilesPerPack: 8,
    weightIgnored: false,
    attributesSynced: true,
    ...extra,
  };
}

describe("install quote product cache", () => {
  it("reads the install fields the daily sync has to store", () => {
    expect(catalogueFromProduct({
      SKU: "JF-TILE",
      Category: "Gym Flooring",
      UOM: "Pack",
      TilesPerPack: 8,
      Weight: 12,
      WeightUnits: "kg",
      Length: 50,
      Width: 50,
      Height: 1,
      DimensionsUnits: "cm",
      HSCode: "95069190",
      CountryOfOriginCode: "ESP",
    })).toMatchObject({
      sku: "JF-TILE",
      category: "Gym Flooring",
      uom: "Pack",
      tilesPerPack: 8,
      netWeightKg: 12,
      weightIgnored: false,
      length: 50,
      width: 50,
      height: 1,
      dimensionUnit: "cm",
      hsCode: "9506919000",
      originCountry: "ES",
    });
    expect(catalogueFromProduct({ SKU: "JF-LB", Weight: 4, WeightUnits: "lb" })).toMatchObject({
      netWeightKg: null,
      weightIgnored: true,
      tilesPerPack: null,
    });
  });

  it("keeps a synced cache row and drops a customs row from before install attributes", () => {
    expect(quoteProductsFromRpc([
      { sku: "JF-NEW", attributesSyncedAt: "2026-12-11T06:00:00Z", category: "Benches", uom: "Each", tilesPerPack: null, netWeightKg: 20, weightIgnored: false, hsCode: "9506919000", origin: "CN" },
      { sku: "JF-OLD", hsCode: "9506919000", origin: "CN", netWeightKg: 4, attributesSyncedAt: null },
    ])).toEqual([
      cached("JF-NEW", {
        category: "Benches",
        uom: "Each",
        tilesPerPack: null,
        netWeightKg: 20,
        length: null,
        width: null,
        height: null,
        dimensionUnit: null,
      }),
    ]);
    expect(quoteProductsFromRpc(null)).toEqual([]);
  });

  it("uses the local row and does not call Cin7 for that SKU", async () => {
    const calls: string[] = [];
    const lines = [{ sku: "JF-TILE", productId: productId(1) }];
    const get: Cin7Getter = async (path) => {
      calls.push(path);
      if (path === "saleList") return { SaleList: [{ SaleID: saleId, OrderNumber: "SO-10000", CustomerID: customerId }] };
      if (path === "sale") return saleBody(lines);
      if (path === "customer") return { CustomerList: [{ ID: customerId, Name: "Shark Fitness" }] };
      throw new Error("unexpected " + path);
    };
    const quote = await readSaleWithProductCache("SO-10000", get, async () => [cached("JF-TILE")]);
    expect(calls).toEqual(["saleList", "sale", "customer"]);
    expect(quote?.lines[0]).toMatchObject({
      sku: "JF-TILE",
      cin7Category: "Gym Flooring",
      uom: "Pack",
      tilesPerPack: 8,
      unitWeightKg: 12,
      length: 50,
      width: 50,
      dimensionUnit: "cm",
      hsCode: "9506919000",
      originCountry: "CN",
    });
    expect(quote?.weightIgnored).toBe(false);
  });

  it("keeps the non-kilogram weight warning from the cache", async () => {
    const lines = [{ sku: "JF-LB", productId: productId(1) }];
    const get: Cin7Getter = async (path) => {
      if (path === "saleList") return { SaleList: [{ SaleID: saleId, OrderNumber: "SO-10000", CustomerID: customerId }] };
      if (path === "sale") return saleBody(lines);
      if (path === "customer") return { CustomerList: [{ ID: customerId, Name: "Shark Fitness" }] };
      throw new Error("unexpected " + path);
    };
    const quote = await readSaleWithProductCache("SO-10000", get, async () => [
      cached("JF-LB", { netWeightKg: null, weightIgnored: true, category: "Benches", uom: "Each", tilesPerPack: null }),
    ]);
    expect(quote?.weightIgnored).toBe(true);
    expect(quote?.lines[0]?.unitWeightKg).toBeNull();
    expect(quote?.lines[0]?.cin7Category).toBe("Benches");
  });

  it("fetches only the SKU missing from the cache", async () => {
    const calls: string[] = [];
    const lines = [
      { sku: "JF-TILE", productId: productId(1) },
      { sku: "JF-NEW", productId: productId(2) },
    ];
    const get: Cin7Getter = async (path, query) => {
      calls.push(path + ":" + (query.ID ?? query.Sku ?? ""));
      if (path === "saleList") return { SaleList: [{ SaleID: saleId, OrderNumber: "SO-10000", CustomerID: customerId }] };
      if (path === "sale") return saleBody(lines);
      if (path === "customer") return { CustomerList: [{ ID: customerId, Name: "Shark Fitness" }] };
      if (path === "product") {
        return {
          Products: [{
            ID: productId(2),
            SKU: "JF-NEW",
            Category: "Benches",
            UOM: "Each",
            Weight: 26,
            WeightUnits: "kg",
            Length: 120,
            Width: 40,
            DimensionsUnits: "cm",
          }],
        };
      }
      throw new Error("unexpected " + path);
    };
    const quote = await readSaleWithProductCache("SO-10000", get, async () => [
      cached("JF-TILE"),
      cached("JF-NEW", { attributesSynced: false, category: "Should not win" }),
    ]);
    expect(calls.filter((call) => call.startsWith("product:"))).toEqual(["product:" + productId(2)]);
    expect(quote?.lines[0]).toMatchObject({ cin7Category: "Gym Flooring", tilesPerPack: 8, unitWeightKg: 12 });
    expect(quote?.lines[1]).toMatchObject({
      sku: "JF-NEW",
      cin7Category: "Benches",
      uom: "Each",
      unitWeightKg: 26,
      length: 120,
      width: 40,
      dimensionUnit: "cm",
    });
  });

  it("reads one missing product once when the sale repeats it", async () => {
    const calls: string[] = [];
    const lines = [
      { sku: "JF-NEW", productId: productId(2) },
      { sku: "JF-NEW", productId: productId(2) },
    ];
    const get: Cin7Getter = async (path, query) => {
      if (path === "product") calls.push(query.ID ?? "");
      if (path === "saleList") return { SaleList: [{ SaleID: saleId, OrderNumber: "SO-10000", CustomerID: customerId }] };
      if (path === "sale") return saleBody(lines);
      if (path === "customer") return { CustomerList: [{ ID: customerId, Name: "Shark Fitness" }] };
      return { Products: [{ ID: productId(2), SKU: "JF-NEW", Category: "Benches", UOM: "Each", Weight: 4, WeightUnits: "kg" }] };
    };
    const quote = await readSaleWithProductCache("SO-10000", get, async () => []);
    expect(calls).toEqual([productId(2)]);
    expect(quote?.lines).toHaveLength(2);
    expect(quote?.lines.every((line) => line.cin7Category === "Benches")).toBe(true);
  });

  it("keeps a 100-line synced quote to the sale and the customer", async () => {
    const calls: string[] = [];
    const lines = Array.from({ length: 100 }, (_, index) => ({ sku: `JF-${index}`, productId: productId(index + 1) }));
    const get: Cin7Getter = async (path) => {
      calls.push(path);
      if (path === "saleList") return { SaleList: [{ SaleID: saleId, OrderNumber: "SO-10000", CustomerID: customerId }] };
      if (path === "sale") return saleBody(lines);
      if (path === "customer") return { CustomerList: [{ ID: customerId, Name: "Shark Fitness" }] };
      throw new Error("unexpected " + path);
    };
    const quote = await readSaleWithProductCache("SO-10000", get, async (skus) => {
      expect(skus).toHaveLength(100);
      return lines.map((line) => cached(line.sku, { category: "Benches", uom: "Each", tilesPerPack: null }));
    });
    expect(calls).toEqual(["saleList", "sale", "customer"]);
    expect(quote?.lines).toHaveLength(100);
    expect(quote?.lines.every((line) => line.cin7Category === "Benches" && line.unitWeightKg === 12)).toBe(true);
  });

  it("limits uncached product reads to three at a time", async () => {
    let inFlight = 0;
    let maxInFlight = 0;
    const lines = Array.from({ length: 9 }, (_, index) => ({ sku: `JF-${index}`, productId: productId(index + 1) }));
    const get: Cin7Getter = async (path, query) => {
      if (path === "saleList") return { SaleList: [{ SaleID: saleId, OrderNumber: "SO-10000", CustomerID: customerId }] };
      if (path === "sale") return saleBody(lines);
      if (path === "customer") return { CustomerList: [{ ID: customerId, Name: "Shark Fitness" }] };
      inFlight += 1;
      maxInFlight = Math.max(maxInFlight, inFlight);
      await new Promise((resolve) => setTimeout(resolve, 20));
      inFlight -= 1;
      const index = Number((query.ID ?? "").slice(-2));
      return {
        Products: [{
          ID: query.ID,
          SKU: `JF-${index - 1}`,
          Category: "Benches",
          UOM: "Each",
          Weight: 4,
          WeightUnits: "kg",
        }],
      };
    };
    const quote = await readSaleWithProductCache("SO-10000", get, async () => []);
    expect(maxInFlight).toBeLessThanOrEqual(3);
    expect(maxInFlight).toBeGreaterThan(1);
    expect(quote?.lines).toHaveLength(9);
  });

  it("does not retry a rate-limited product read itself", async () => {
    let products = 0;
    const lines = [{ sku: "JF-NEW", productId: productId(1) }];
    const get: Cin7Getter = async (path) => {
      if (path === "saleList") return { SaleList: [{ SaleID: saleId, OrderNumber: "SO-10000", CustomerID: customerId }] };
      if (path === "sale") return saleBody(lines);
      if (path === "customer") return { CustomerList: [{ ID: customerId, Name: "Shark Fitness" }] };
      products += 1;
      throw new Error("Cin7 rate limit. Try again in a minute.");
    };
    await expect(readSaleWithProductCache("SO-10000", get, async () => [])).rejects.toThrow(/rate limit/);
    expect(products).toBe(1);
  });
});
