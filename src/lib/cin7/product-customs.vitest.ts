import { describe, expect, it } from "vitest";
import { destinationCountryOf, readCin7Sale, type Cin7Getter } from "./read-sale";

const saleId = "11111111-1111-4111-8111-111111111111";
const customerId = "22222222-2222-4222-8222-222222222222";
const productId = "33333333-3333-4333-8333-333333333333";

function getter(product: Record<string, unknown>): Cin7Getter {
  return async (path) => {
    if (path === "saleList") {
      return { SaleList: [{ SaleID: saleId, OrderNumber: "SO-00819", CustomerID: customerId }] };
    }
    if (path === "sale") {
      return {
        ID: saleId,
        Customer: "Sample Fitness Club",
        CustomerID: customerId,
        Currency: "GBP",
        BillingAddress: { Line1: "1 Road", City: "Lynn", Country: "United Kingdom" },
        ShippingAddress: { Line1: "1 Road", City: "Lynn", Country: "Spain", Postcode: "28001" },
        Order: {
          SaleOrderNumber: "SO-00819",
          Lines: [{ ID: "line-1", ProductID: productId, SKU: "JF-SFM-BLK-10-1200", Name: "Studio functional machine", Quantity: 1, Price: 10, Tax: 0, Total: 10 }],
          TotalBeforeTax: 10,
          Tax: 0,
          Total: 10,
        },
      };
    }
    if (path === "product") return { Products: [{ ID: productId, SKU: "JF-SFM-BLK-10-1200", ...product }] };
    if (path === "customer") {
      return { CustomerList: [{ ID: customerId, Name: "Sample Fitness Club", Addresses: [] }] };
    }
    throw new Error("unexpected " + path);
  };
}

describe("Cin7 product customs fields", () => {
  it("normalises the HS code and stores the origin as ISO2", async () => {
    const named = await readCin7Sale("SO-00819", getter({ HSCode: "95069190", CountryOfOrigin: "Spain", CountryOfOriginCode: "ESP", Weight: 12, WeightUnits: "kg" }));
    expect(named?.lines[0]).toMatchObject({ sku: "JF-SFM-BLK-10-1200", hsCode: "9506919000", originCountry: "ES", unitWeightKg: 12 });
    const coded = await readCin7Sale("SO-00819", getter({ HSCode: "9506.91", CountryOfOrigin: "", CountryOfOriginCode: "ESP" }));
    expect(coded?.lines[0]).toMatchObject({ hsCode: "9506910000", originCountry: "ES" });
    const codeFirst = await readCin7Sale("SO-00819", getter({ CountryOfOrigin: "Spain", CountryOfOriginCode: "PAK" }));
    expect(codeFirst?.lines[0]?.originCountry).toBe("PK");
  });

  it("prefills contact, FedEx, the delivery city and the tax number", async () => {
    const quote = await readCin7Sale("SO-00819", async (path) => {
      if (path === "saleList") return { SaleList: [{ SaleID: saleId, OrderNumber: "SO-00819", CustomerID: customerId }] };
      if (path === "sale") {
        return {
          ID: saleId,
          Customer: "NonStop Gym SA",
          CustomerID: customerId,
          Contact: "Johann",
          Email: "cornavin@nonstopgym.com",
          Carrier: "FEDI",
          Currency: "CHF",
          BillingAddress: { Line1: "Rue de Cornavin", City: "Genève", Country: "Switzerland" },
          ShippingAddress: { Line1: "Rue de Cornavin", City: "Genève", Country: "Switzerland", Postcode: "1201" },
          Order: {
            SaleOrderNumber: "SO-00819",
            Lines: [{ ID: "line-1", ProductID: productId, SKU: "JF-SFM-BLK-10-1200", Name: "Studio functional machine", Quantity: 1, Price: 10, Tax: 0, Total: 10 }],
            TotalBeforeTax: 10, Tax: 0, Total: 10,
          },
        };
      }
      if (path === "product") return { Products: [{ ID: productId, SKU: "JF-SFM-BLK-10-1200", HSCode: "95069190", CountryOfOriginCode: "ESP", Weight: 12, WeightUnits: "kg" }] };
      if (path === "customer") {
        return {
          CustomerList: [{
            ID: customerId,
            Name: "NonStop Gym SA",
            TaxNumber: "CHE-123.456.789",
            Carrier: "FedEx",
            Contacts: [{ Name: "Office", Email: "office@nonstopgym.com", Default: true }],
            Addresses: [],
          }],
        };
      }
      throw new Error("unexpected " + path);
    });
    expect(quote).toMatchObject({
      contactName: "Johann",
      contactEmail: "cornavin@nonstopgym.com",
      courier: "FedEx",
      deliveryCity: "Genève",
      destinationCountry: "CH",
      buyerVat: "CHE-123.456.789",
    });
    const fallback = await readCin7Sale("SO-00819", async (path) => {
      if (path === "saleList") return { SaleList: [{ SaleID: saleId, OrderNumber: "SO-00819", CustomerID: customerId }] };
      if (path === "sale") {
        return {
          ID: saleId, Customer: "NonStop Gym SA", CustomerID: customerId, Carrier: "ZZZZ", Currency: "CHF",
          ShippingAddress: { Line1: "Rue de Cornavin", City: "Genève", Country: "Switzerland" },
          Order: { SaleOrderNumber: "SO-00819", Lines: [{ ProductID: productId, SKU: "JF-SFM-BLK-10-1200", Name: "Machine", Quantity: 1, Total: 10 }], TotalBeforeTax: 10, Tax: 0, Total: 10 },
        };
      }
      if (path === "product") return { Products: [{ ID: productId, SKU: "JF-SFM-BLK-10-1200" }] };
      if (path === "customer") return { CustomerList: [{ ID: customerId, Name: "NonStop Gym SA", Carrier: "FedEx", Contacts: [{ Name: "Johann", Email: "cornavin@nonstopgym.com", Default: true }], Addresses: [] }] };
      throw new Error("unexpected " + path);
    });
    expect(fallback).toMatchObject({ contactName: "Johann", contactEmail: "cornavin@nonstopgym.com", courier: "FedEx" });
  });

  it("uses the sale shipping country even when that address has no street", () => {
    expect(destinationCountryOf(null, {
      ShippingAddress: { Country: "Switzerland" },
      BillingAddress: { Line1: "56 Oldmedow Road", City: "King's Lynn", Country: "United Kingdom" },
    })).toBe("CH");
    expect(destinationCountryOf(null, { ShippingAddress: { Country: "Suisse" } })).toBe("CH");
    expect(destinationCountryOf(null, { ShippingAddress: { Country: "Schweiz" } })).toBe("CH");
    expect(destinationCountryOf(null, { ShippingAddress: { Country: "CH" } })).toBe("CH");
    expect(destinationCountryOf(null, { ShippingAddress: { Country: "UK" } })).toBe("GB");
    expect(destinationCountryOf({
      Addresses: [{ Type: "Shipping", DefaultForType: true, Country: "Switzerland" }],
    }, {})).toBe("CH");
    expect(destinationCountryOf(null, {})).toBeNull();
  });

  it("maps Cin7 English country names that are not in the short list", () => {
    const country = (name: string) => destinationCountryOf(null, { ShippingAddress: { Country: name } });
    expect(country("Latvia")).toBe("LV");
    expect(country("latvia")).toBe("LV");
    expect(country("  LATVIA  ")).toBe("LV");
    expect(country("Bulgaria")).toBe("BG");
    expect(country("Kuwait")).toBe("KW");
    expect(country("Iceland")).toBe("IS");
    expect(country("Czechia")).toBe("CZ");
    expect(country("Czech Republic")).toBe("CZ");
    expect(country("Czech  Republic")).toBe("CZ");
    expect(country("Turkey")).toBe("TR");
    expect(country("Türkiye")).toBe("TR");
    expect(country("Holland")).toBe("NL");
    expect(country("United Arab Emirates")).toBe("AE");
    expect(country("UAE")).toBe("AE");
    expect(country("USA")).toBe("US");
    expect(country("United States")).toBe("US");
    expect(country("United States of America")).toBe("US");
    expect(country("Great Britain")).toBe("GB");
    expect(country("England")).toBe("GB");
    expect(country("Scotland")).toBe("GB");
    expect(country("Wales")).toBe("GB");
    expect(country("Northern Ireland")).toBe("GB");
    expect(country("Northern  Ireland")).toBe("GB");
    expect(country("United Kingdom")).toBe("GB");
    expect(country("UK")).toBe("GB");
    expect(country("EL")).toBe("GR");
    expect(country("CH")).toBe("CH");
    expect(country("ESP")).toBe("ES");
    expect(country("LVA")).toBe("LV");
    expect(country("NI")).toBe("NI");
    expect(country("ZZ")).toBe("ZZ");
    expect(country("XXX")).toBeNull();
    expect(country("Atlantis")).toBeNull();
    expect(destinationCountryOf({
      Addresses: [{ Type: "Shipping", DefaultForType: true, Country: "Bulgaria" }],
    }, {})).toBe("BG");
  });
});
