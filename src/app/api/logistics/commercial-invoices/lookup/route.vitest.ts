import { beforeEach, describe, expect, it, vi } from "vitest";
import { POST } from "./route";
import { incomingDraft } from "@/features/logistics/commercial-invoice/retrieve";
import type { InvoiceOrder } from "@/features/logistics/commercial-invoice/rules";
import type { Cin7Getter } from "@/lib/cin7/read-sale";

const saleId = "11111111-1111-4111-8111-111111111111";
const customerId = "22222222-2222-4222-8222-222222222222";
const productId = "33333333-3333-4333-8333-333333333333";

const fixture = vi.hoisted(() => ({
  country: "Latvia",
  withAddress: true,
  quote: false,
  taxNumber: "",
  customs: [] as unknown[],
  calls: [] as string[],
  trade: null as { vat_number: string | null; eori_number: string | null } | null,
  history: [] as { buyer: { name?: string; vat?: string; eori?: string } }[],
}));

const latviaGet: Cin7Getter = async (path, query) => {
  fixture.calls.push(path);
  if (path === "saleList") {
    const number = query.Search ?? "";
    return { SaleList: [{ SaleID: saleId, OrderNumber: number, CustomerID: customerId }] };
  }
  if (path === "sale") {
    const address = fixture.withAddress
      ? { Line1: "1 Elizabetes iela", City: "Riga", Country: fixture.country, Postcode: "LV-1010" }
      : { Country: fixture.country };
    return {
      ID: saleId,
      Customer: "Wynn Ltd",
      CustomerID: customerId,
      Currency: "EUR",
      BillingAddress: address,
      ShippingAddress: address,
      Status: fixture.quote ? "ESTIMATING" : "ORDERED",
      Quote: fixture.quote ? {
        Status: "DRAFT",
        Lines: [{ ID: "line-1", ProductID: productId, SKU: "JF-EX1", Name: "Gym bench", Quantity: 1, Price: 10, Tax: 0, Total: 10 }],
        TotalBeforeTax: 10,
        Tax: 0,
        Total: 10,
      } : undefined,
      Order: fixture.quote ? { Lines: [] } : {
        SaleOrderNumber: "SO-00871",
        Lines: [{ ID: "line-1", ProductID: productId, SKU: "JF-EX1", Name: "Gym bench", Quantity: 1, Price: 10, Tax: 0, Total: 10 }],
        TotalBeforeTax: 10,
        Tax: 0,
        Total: 10,
      },
    };
  }
  if (path === "product") return { Products: [{ ID: productId, SKU: "JF-EX1", Name: "Gym bench" }] };
  if (path === "customer") return { CustomerList: [{ ID: customerId, Name: "Wynn Ltd", TaxNumber: fixture.taxNumber, Addresses: [] }] };
  throw new Error("unexpected " + path);
};

vi.mock("@/features/logistics/commercial-invoice/access", () => ({
  requireLogisticsApi: async () => ({ profile: { id: "office" }, error: null, status: 200 }),
}));

vi.mock("@/lib/cin7/client", () => ({
  cin7IsConnected: () => true,
  connectedCin7Get: () => latviaGet,
}));

vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({
    rpc: async () => ({ data: fixture.customs, error: null }),
    schema: () => ({
      from: (table: string) => {
        if (table === "customer_trade_details") {
          return {
            select: () => ({
              eq: () => ({
                maybeSingle: async () => ({ data: fixture.trade, error: null }),
              }),
            }),
          };
        }
        return {
          select: () => ({
            eq: () => ({
              filter: () => ({
                order: () => ({
                  limit: async () => ({ data: fixture.history, error: null }),
                }),
              }),
            }),
          }),
        };
      },
    }),
  }),
}));

function lookup(orderNumbers: string) {
  return POST(new Request("http://localhost/api/logistics/commercial-invoices/lookup", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ orderNumbers }),
  }));
}

describe("commercial invoice Cin7 lookup", () => {
  beforeEach(() => {
    fixture.country = "Latvia";
    fixture.withAddress = true;
    fixture.quote = false;
    fixture.customs = [];
    fixture.calls = [];
    fixture.taxNumber = "";
    fixture.trade = null;
    fixture.history = [];
  });

  it("returns 200 with destination country LV for 00871 and SO-00871", async () => {
    for (const orderNumbers of ["00871", "SO-00871"]) {
      const response = await lookup(orderNumbers);
      expect(response.status).toBe(200);
      const body = await response.json() as { orders: InvoiceOrder[] };
      expect(body.orders[0]).toMatchObject({
        orderNumber: "SO-00871",
        country: "LV",
        deliveryCity: "Riga",
        buyer: { name: "Wynn Ltd" },
      });
      expect(incomingDraft(body.orders).destinationCountry).toBe("LV");
    }
  });

  it("says when the buyer address is missing", async () => {
    fixture.withAddress = false;
    const response = await lookup("SO-00871");
    expect(response.status).toBe(422);
    expect(await response.json()).toEqual({ error: "SO-00871 has no buyer address." });
  });

  it("says when the sale is still a quote", async () => {
    fixture.quote = true;
    const response = await lookup("01435");
    expect(response.status).toBe(422);
    expect(await response.json()).toEqual({ error: "SO-01435 is still a quote in Cin7. Authorise the order first." });
    expect(fixture.calls.includes("product")).toBe(false);
  });

  it("does not call Cin7 for a SKU already in product customs", async () => {
    fixture.customs = [{ sku: "JF-EX1", hsCode: "9506919000", origin: "ES", netWeightKg: 12, length: 80, width: 40, height: 30, dimensionUnit: "cm" }];
    const response = await lookup("SO-00871");
    expect(response.status).toBe(200);
    const body = await response.json() as { orders: InvoiceOrder[] };
    expect(body.orders[0]?.lines[0]).toMatchObject({ hsCode: "9506919000", originCountry: "ES", unitWeightKg: 12 });
    expect(fixture.calls.includes("product")).toBe(false);
  });

  it("fills VAT and EORI from the saved customer, ahead of Cin7 and an older invoice", async () => {
    fixture.taxNumber = "IE-CIN7";
    fixture.trade = { vat_number: "IE3638889AH", eori_number: "IE3638889AH" };
    fixture.history = [{ buyer: { name: "Wynn Ltd", vat: "IE-OLD", eori: "IE-OLD-EORI" } }];
    const response = await lookup("SO-00871");
    expect(response.status).toBe(200);
    const body = await response.json() as { orders: InvoiceOrder[] };
    expect(body.orders[0]?.buyer).toMatchObject({ vat: "IE3638889AH", eori: "IE3638889AH" });
  });

  it("uses the last issued invoice when nothing is saved for that customer", async () => {
    fixture.history = [{ buyer: { name: "Wynn Ltd", vat: "IE-OLD", eori: "IE-OLD-EORI" } }];
    const response = await lookup("SO-00871");
    expect(response.status).toBe(200);
    const body = await response.json() as { orders: InvoiceOrder[] };
    expect(body.orders[0]?.buyer).toMatchObject({ vat: "IE-OLD", eori: "IE-OLD-EORI" });
  });

  it("says when Cin7 has no destination country", async () => {
    fixture.country = "Atlantis";
    const response = await lookup("SO-00871");
    expect(response.status).toBe(422);
    expect(await response.json()).toEqual({ error: "SO-00871 has no destination country in Cin7." });
  });
});
