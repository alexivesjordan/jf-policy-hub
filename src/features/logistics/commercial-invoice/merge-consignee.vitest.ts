import { describe, expect, it } from "vitest";
import { readCin7Sale, type Cin7Getter } from "@/lib/cin7/read-sale";
import type { Cin7Quote } from "@/lib/cin7/types";
import { ordersFromCin7 } from "./prepare";
import { incomingDraft } from "./retrieve";
import { mergeInvoiceOrders, type InvoiceOrder } from "./rules";

const seller = {
  name: "Jordan Fitness Ltd",
  address: "King's Lynn, United Kingdom",
  vat: "GB385438070",
  eori: "GB385438070001",
};

const customerId = "22222222-2222-4222-8222-222222222222";
const refused = "Different consignees or delivery addresses cannot be merged.";
const withCompany = "BLK BOX Fitness Ltd, 4 Cloughfern Avenue, Newtownabbey, Co Antrim, BT37 0UB";
const withoutCompany = "4 Cloughfern Avenue, Newtownabbey, Co Antrim, BT37 0UB";

function shipping(company: string, overrides: Record<string, string> = {}) {
  return {
    Company: company,
    Line1: "4 Cloughfern Avenue",
    Line2: "",
    City: "Newtownabbey",
    State: "Co Antrim",
    Postcode: "BT37 0UB",
    Country: "United Kingdom",
    ...overrides,
  };
}

function getter(saleId: string, orderNumber: string, address: Record<string, unknown>): Cin7Getter {
  return async (pathName) => {
    if (pathName === "sale") {
      return {
        ID: saleId,
        Customer: "BLK BOX Fitness Ltd",
        CustomerID: customerId,
        Currency: "GBP",
        Email: "",
        Contact: "",
        BillingAddress: {
          Company: "BLK BOX Fitness Ltd",
          Line1: "Accounts Office",
          City: "Newtownabbey",
          State: "Co Antrim",
          Postcode: "BT37 0UB",
          Country: "United Kingdom",
        },
        ShippingAddress: address,
        Order: {
          SaleOrderNumber: orderNumber,
          Lines: [{
            ProductID: "33333333-3333-4333-8333-333333333333",
            SKU: "JF-BENCH",
            Name: "Gym bench",
            Quantity: 1,
            Price: 100,
            Tax: 0,
            Total: 100,
          }],
          TotalBeforeTax: 100,
          Tax: 0,
          Total: 100,
        },
      };
    }
    if (pathName === "customer") {
      return { CustomerList: [{ ID: customerId, Name: "BLK BOX Fitness Ltd", Currency: "GBP", Addresses: [], Contacts: [] }] };
    }
    if (pathName === "product") return { Products: [] };
    throw new Error(pathName);
  };
}

async function sale(orderNumber: "SO-00600" | "SO-01135", address: Record<string, unknown>): Promise<Cin7Quote> {
  const saleId = orderNumber === "SO-00600"
    ? "60000000-0000-4000-8000-000000000600"
    : "11350000-0000-4000-8000-000000001135";
  const quote = await readCin7Sale(saleId, getter(saleId, orderNumber, address), { skipProducts: true });
  if (!quote) throw new Error("Missing " + orderNumber);
  return quote;
}

function merged(quotes: Cin7Quote[]) {
  return mergeInvoiceOrders(ordersFromCin7(quotes, []), seller);
}

describe("BLK BOX consignee merge", () => {
  it("merges a blank shipping company with the customer name and prints that company once", async () => {
    const named = await sale("SO-00600", shipping("BLK BOX Fitness Ltd"));
    const blank = await sale("SO-01135", shipping(""));
    expect(named.consigneeAddress).toBe(withCompany);
    expect(blank.consigneeAddress).toBe(withoutCompany);
    expect(named.shippingAddress).toMatchObject({
      company: "BLK BOX Fitness Ltd",
      line1: "4 Cloughfern Avenue",
      line2: "",
      city: "Newtownabbey",
      state: "Co Antrim",
      postcode: "BT37 0UB",
      country: "United Kingdom",
    });
    expect(blank.shippingAddress?.company).toBe("");

    const blankFirst = merged([blank, named]);
    const namedFirst = merged([named, blank]);
    expect(blankFirst.orders).toEqual(["SO-01135", "SO-00600"]);
    expect(blankFirst.consignee.name).toBe("BLK BOX Fitness Ltd");
    expect(blankFirst.consignee.address).toBe(withCompany);
    expect(namedFirst.consignee.address).toBe(withCompany);
    expect(blankFirst.consignee.address.match(/BLK BOX Fitness Ltd/g)).toEqual(["BLK BOX Fitness Ltd"]);

    const form = incomingDraft(ordersFromCin7([blank, named], []));
    expect(form.consignee.address).toBe(withCompany);
    expect(form.shipment?.deliveryAddress).toBe(withCompany);
  });

  it("treats Ltd and Limited, light punctuation, and UK as the same delivery", async () => {
    const named = await sale("SO-00600", shipping("BLK BOX Fitness Limited.", {
      State: "Co. Antrim",
      Postcode: "bt370ub",
      Country: "UK",
    }));
    const blank = await sale("SO-01135", shipping(""));
    const draft = merged([blank, named]);
    expect(draft.consignee.address).toBe("BLK BOX Fitness Limited., 4 Cloughfern Avenue, Newtownabbey, Co. Antrim, BT37 0UB");
    expect(draft.consignee.address.match(/BLK BOX Fitness Limited/g)).toEqual(["BLK BOX Fitness Limited"]);
  });

  it("treats France and FR as the same country", async () => {
    const france = await sale("SO-00600", shipping("BLK BOX Fitness Ltd", { Country: "France" }));
    const code = await sale("SO-01135", shipping("", { Country: "FR" }));
    expect(merged([france, code]).consignee.address).toBe(withCompany);
  });

  it("refuses a shipping company that names a different recipient", async () => {
    const named = await sale("SO-00600", shipping("BLK BOX Fitness Ltd"));
    const other = await sale("SO-01135", shipping("Harbour Gym Ltd"));
    expect(() => merged([named, other])).toThrow(refused);
  });

  it("refuses a different postcode when the company would otherwise match", async () => {
    const named = await sale("SO-00600", shipping("BLK BOX Fitness Ltd"));
    const other = await sale("SO-01135", shipping("", { Postcode: "BT37 0UA" }));
    expect(() => merged([named, other])).toThrow(refused);
  });

  it("still merges two orders that name the same other recipient", async () => {
    const left = await sale("SO-00600", shipping("Harbour Gym Ltd"));
    const right = await sale("SO-01135", shipping("Harbour Gym Limited"));
    const draft = merged([left, right]);
    expect(draft.consignee.address).toBe("Harbour Gym Ltd, 4 Cloughfern Avenue, Newtownabbey, Co Antrim, BT37 0UB");
    expect(draft.orders).toEqual(["SO-00600", "SO-01135"]);
  });
});

function orderWithoutParts(address: string): InvoiceOrder {
  return {
    id: address,
    orderNumber: "SO-00001",
    buyer: { name: "BLK BOX Fitness Ltd", address: "Accounts Office", vat: "", eori: "" },
    consignee: { name: "BLK BOX Fitness Ltd", address, vat: "", eori: "" },
    country: "GB",
    currency: "GBP",
    warnings: [],
    lines: [{
      id: "line-1",
      orderNumber: "SO-00001",
      sku: "JF-BENCH",
      productName: "Gym bench",
      orderedQuantity: 1,
      shippedQuantity: 1,
      unitNetValue: 100,
      hsCode: "950691",
      originCountry: "CN",
      unitWeightKg: 10,
    }],
  };
}

describe("orders that have no delivery parts", () => {
  it("still compares the consignee address string", () => {
    const left = orderWithoutParts(withCompany);
    const right = { ...orderWithoutParts(withoutCompany), id: "blank", orderNumber: "SO-00002", lines: [{ ...orderWithoutParts(withoutCompany).lines[0]!, orderNumber: "SO-00002", id: "line-2" }] };
    expect(() => mergeInvoiceOrders([left, right], seller)).toThrow(refused);
  });
});
