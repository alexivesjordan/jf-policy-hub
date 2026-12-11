import { describe, expect, it } from "vitest";
import { readSalesSkippingProducts, withLocalCustoms } from "@/features/logistics/commercial-invoice/load-sales";
import {
  applyCachedCustoms,
  attachUncachedProducts,
  customsFromProduct,
  readCin7Sale,
  type Cin7Getter,
} from "./read-sale";

const saleA = "11111111-1111-4111-8111-111111111111";
const saleB = "44444444-4444-4444-8444-444444444444";
const customerId = "22222222-2222-4222-8222-222222222222";
const productId = "33333333-3333-4333-8333-333333333333";

function saleBody(id: string, number: string, extra: Record<string, unknown> = {}) {
  return {
    ID: id,
    Customer: "Shark Fitness",
    CustomerID: customerId,
    Currency: "GBP",
    BillingAddress: { Line1: "1 Road", City: "Lynn", Country: "United Kingdom" },
    ShippingAddress: { Line1: "1 Road", City: "Lynn", Country: "France", Postcode: "75001" },
    Order: {
      SaleOrderNumber: number,
      Lines: [{ ID: "line-1", ProductID: productId, SKU: "JF-EX1", Name: "Gym bench", Quantity: 1, Price: 10, Tax: 0, Total: 10 }],
      TotalBeforeTax: 10,
      Tax: 0,
      Total: 10,
    },
    ...extra,
  };
}

describe("commercial invoice Cin7 cache", () => {
  it("reads customs fields the daily sync has to store", () => {
    expect(customsFromProduct({
      SKU: "JF-EX1",
      HSCode: "9506.91",
      CountryOfOriginCode: "ESP",
      Weight: 12,
      WeightUnits: "kg",
      Length: 120,
      Width: 40,
      Height: 0,
      DimensionsUnits: "cm",
    })).toEqual({
      sku: "JF-EX1",
      hsCode: "9506910000",
      originCountry: "ES",
      netWeightKg: 12,
      length: 120,
      width: 40,
      height: null,
      dimensionUnit: "cm",
    });
    expect(customsFromProduct({ SKU: "JF-EX1", Weight: 12, WeightUnits: "lb" }).netWeightKg).toBeNull();
  });

  it("skips product reads and shares one customer across orders", async () => {
    const calls: string[] = [];
    const get: Cin7Getter = async (path, query) => {
      calls.push(path);
      if (path === "saleList") {
        const number = query.Search ?? "";
        const id = number.endsWith("2") ? saleB : saleA;
        return { SaleList: [{ SaleID: id, OrderNumber: number, CustomerID: customerId }] };
      }
      if (path === "sale") return saleBody(query.ID === saleB ? saleB : saleA, query.ID === saleB ? "SO-00002" : "SO-00001");
      if (path === "customer") return { CustomerList: [{ ID: customerId, Name: "Shark Fitness", Addresses: [] }] };
      throw new Error("unexpected " + path);
    };
    const sales = await readSalesSkippingProducts(["SO-00001", "SO-00002"], get);
    expect(sales.map((sale) => sale?.number)).toEqual(["SO-00001", "SO-00002"]);
    expect(calls.filter((path) => path === "customer")).toEqual(["customer"]);
    expect(calls.includes("product")).toBe(false);
    expect(sales[0]?.lines[0]?.hsCode ?? null).toBeNull();
  });

  it("uses the local customs row and does not call Cin7 for that SKU", async () => {
    const calls: string[] = [];
    const get: Cin7Getter = async (path) => {
      calls.push(path);
      throw new Error("unexpected " + path);
    };
    const sale = saleBody(saleA, "SO-00001");
    const quote = await readCin7Sale("SO-00001", async (path, query) => {
      if (path === "saleList") return { SaleList: [{ SaleID: saleA, OrderNumber: "SO-00001", CustomerID: customerId }] };
      if (path === "sale") return sale;
      if (path === "customer") return { CustomerList: [{ ID: customerId, Name: "Shark Fitness" }] };
      calls.push(path + query.ID);
      throw new Error("unexpected " + path);
    }, { skipProducts: true });
    expect(quote).toBeTruthy();
    const [filled] = await withLocalCustoms([quote!], [{
      sku: "JF-EX1",
      hsCode: "9506919000",
      origin: "CN",
      netWeightKg: 8,
      length: 110,
      width: 50,
      height: 40,
      dimensionUnit: "cm",
    }], get);
    expect(calls).toEqual([]);
    expect(filled?.lines[0]).toMatchObject({
      hsCode: "9506919000",
      originCountry: "CN",
      unitWeightKg: 8,
      length: 110,
      width: 50,
      height: 40,
      dimensionUnit: "cm",
    });
  });

  it("fetches a missing SKU once when it is on more than one order", async () => {
    const calls: string[] = [];
    const get: Cin7Getter = async (path, query) => {
      calls.push(path + ":" + (query.ID ?? ""));
      return {
        Products: [{
          ID: productId,
          SKU: "JF-EX1",
          HSCode: "95069190",
          CountryOfOriginCode: "ESP",
          Weight: 4,
          WeightUnits: "kg",
          Length: 20,
          Width: 10,
          Height: 5,
          DimensionsUnits: "cm",
        }],
      };
    };
    const line = {
      sku: "JF-EX1",
      productName: "Gym bench",
      category: null,
      productId,
      qty: 1,
    };
    const quotes = await attachUncachedProducts([
      { id: saleA, number: "SO-1", customerName: "A", customerRef: "", segment: null, customerType: null, lines: [{ ...line }] },
      { id: saleB, number: "SO-2", customerName: "A", customerRef: "", segment: null, customerType: null, lines: [{ ...line, sku: "JF-EX1" }] },
    ], new Set(), get);
    expect(calls).toEqual(["product:" + productId]);
    expect(quotes[0]?.lines[0]?.hsCode).toBe("9506919000");
    expect(quotes[1]?.lines[0]?.originCountry).toBe("ES");
    expect(quotes[0]?.lines[0]?.length).toBe(20);
  });

  it("marks an estimating sale with quote lines as still a quote", async () => {
    const get: Cin7Getter = async (path) => {
      if (path === "saleList") return { SaleList: [{ SaleID: saleA, OrderNumber: "SO-01435", CustomerID: customerId }] };
      if (path === "sale") {
        return {
          ID: saleA,
          Status: "ESTIMATING",
          Customer: "Shark Fitness",
          CustomerID: customerId,
          Currency: "GBP",
          BillingAddress: { Line1: "1 Road", City: "Lynn", Country: "United Kingdom" },
          Quote: {
            Status: "DRAFT",
            Lines: [{ ID: "q1", ProductID: productId, SKU: "JF-EX1", Name: "Gym bench", Quantity: 1, Total: 10 }],
            TotalBeforeTax: 10,
            Tax: 0,
            Total: 10,
          },
          Order: { Lines: [] },
        };
      }
      if (path === "customer") return { CustomerList: [{ ID: customerId, Name: "Shark Fitness" }] };
      throw new Error("unexpected " + path);
    };
    const quote = await readCin7Sale("SO-01435", get, { skipProducts: true });
    expect(quote?.quoteOnly).toBe(true);
    expect(quote?.usedQuoteLines).toBe(true);
    const empty = await readCin7Sale(saleA, async (path) => {
      if (path === "sale") {
        return {
          ID: saleA,
          Status: "ESTIMATING",
          CustomerID: customerId,
          Currency: "GBP",
          BillingAddress: { Line1: "1 Road" },
          Quote: { Status: "DRAFT", Lines: [] },
          Order: { Lines: [] },
        };
      }
      if (path === "customer") return { CustomerList: [{ ID: customerId, Name: "Shark Fitness" }] };
      throw new Error("unexpected " + path);
    }, { skipProducts: true });
    expect(empty?.quoteOnly).toBe(true);
    expect(empty?.usedQuoteLines).toBe(false);
    expect(applyCachedCustoms(quote!, []).lines).toHaveLength(1);
  });
});
