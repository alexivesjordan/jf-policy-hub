import { describe, expect, it } from "vitest";
import { quotePdf, shipmentPdf } from "@/features/logistics/landed-cost/pdf";
import type { QuoteView } from "@/features/logistics/landed-cost/quote";
import type { ShipmentQuote } from "@/features/logistics/landed-cost/shipment";
import { pdfBytesToLayoutText } from "@/lib/quotes/pdf-text";

function quote(): QuoteView {
  return {
    estimate: true,
    stale: false,
    rateSource: "gbp",
    unitsPerGbp: 1,
    ratePeriod: null,
    dutySource: "UK Trade Tariff",
    description: "Gym equipment",
    commodityCode: "950691",
    origin: "CN",
    destination: "GB",
    incoterm: "FOB",
    customsValuePence: 100000,
    dutyPence: 2500,
    dutyPercent: 2.5,
    dutyLabel: "2.50%",
    rulesOfOrigin: false,
    thirdCountryPercent: 2.5,
    preferenceAvailable: false,
    additional: [],
    vatPence: 20500,
    vatPercent: 20,
    otherChargesPence: 0,
    landedPence: 123000,
    perUnitPence: null,
    quantity: null,
    quotaAvailable: false,
    exporterSpecific: false,
  };
}

describe("landed cost PDF", () => {
  it("renders a quote PDF with the landed total", async () => {
    const bytes = await quotePdf(quote(), "Landed cost");
    expect(Buffer.from(bytes.subarray(0, 5)).toString("latin1")).toBe("%PDF-");
    const text = await pdfBytesToLayoutText(bytes);
    expect(text).toContain("Jordan Pulse");
    expect(text).toContain("Landed cost");
    expect(text).toContain("950691");
    expect(text).toContain("Estimate");
  });

  it("renders a shipment PDF from standard fonts", async () => {
    const shipment: ShipmentQuote = {
      estimate: false,
      stale: false,
      totals: {
        customsValuePence: 50000,
        dutyPence: 1000,
        additionalPence: 0,
        vatPence: 10200,
        otherChargesPence: 0,
        landedPence: 61200,
      },
      lines: [{
        sku: "JF-1",
        description: "Lat pulldown",
        hsCode: "950691",
        origin: "CN",
        quantity: 1,
        goodsValue: 500,
        error: null,
        result: quote(),
      }],
    };
    const bytes = await shipmentPdf(shipment, "SO-100");
    expect(Buffer.from(bytes.subarray(0, 5)).toString("latin1")).toBe("%PDF-");
    const text = await pdfBytesToLayoutText(bytes);
    expect(text).toContain("SO-100");
    expect(text).toContain("JF-1");
    expect(text).toContain("Landed cost");
  });
});
