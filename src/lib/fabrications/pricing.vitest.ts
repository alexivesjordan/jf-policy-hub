import { describe, expect, it } from "vitest";
import { emptyLabour } from "./types";
import {
  TRADE_COST,
  priceQuote,
  pricingStrategyFor,
  workbookLabourCost,
  workbookPricingStrategy,
} from "./pricing";

function sample() {
  const labour = emptyLabour();
  labour.workshop.normal = 2;
  labour.workshop.saturday_t15 = 3;
  labour.workshop.saturday_2t = 1;
  labour.workshop.sunday_2t = 4;
  labour.folding.normal = 1;
  labour.assembly.saturday_t15 = 2;
  labour.fitness.sunday_2t = 1;
  return labour;
}

describe("fabrications quote math", () => {
  it("treats workshop overtime as hours on the cost side", () => {
    const labour = emptyLabour();
    labour.workshop.saturday_t15 = 3;
    labour.workshop.saturday_2t = 1;
    labour.workshop.sunday_2t = 4;
    // Spreadsheet bug multiplied by 8, 4 and 12. Hours stay 3, 1 and 4.
    expect(workbookLabourCost(labour)).toBe(3 * 33 + 1 * 44 + 4 * 44);
    expect(workbookLabourCost(labour)).not.toBe(3 * 8 * 33 + 1 * 4 * 44 + 4 * 12 * 44);
  });

  it("uses trade cost for assembly and fitness and ignores lad rates", () => {
    const labour = emptyLabour();
    labour.assembly.normal = 2;
    labour.fitness.saturday_t15 = 1;
    expect(workbookLabourCost(labour)).toBe(2 * TRADE_COST.normal + TRADE_COST.saturday_t15);
    expect(workbookLabourCost(labour)).not.toBe(2 * 19.21 + 19.21);
  });

  it("marks up materials only and charges 20% VAT on the ex-VAT total", () => {
    const labour = sample();
    const totals = priceQuote({
      category: "fabrication",
      labour,
      materials: [
        { id: "1", description: "Box section", qty: 2, unitCost: 10 },
        { id: "2", description: "MISC", qty: 1, unitCost: 8, misc: true },
      ],
      extrasNotAllowedFor: 5,
    });
    expect(totals.materials).toBe(28);
    expect(totals.markup).toBe(7);
    expect(totals.labourSell).toBe(1 * 45 + 2 * 60 + 3 * 60 * 1.5 + 1 * 60 * 2 + 4 * 60 * 2 + 2 * 45 * 1.5 + 1 * 45 * 2);
    expect(totals.totalExVat).toBe(totals.materials + totals.markup + totals.labourSell);
    expect(totals.vat).toBe(Math.round(totals.totalExVat * 0.2 * 100) / 100);
    expect(totals.totalIncVat).toBe(Math.round((totals.totalExVat + totals.vat) * 100) / 100);
    expect(totals.profit).toBe(Math.round((totals.totalExVat - totals.materials - totals.labourCost - 5) * 100) / 100);
    expect(totals.markup).not.toBe((totals.materials + totals.labourSell) * 0.25);
  });

  it("uses the same workbook strategy for powder coating quotes", () => {
    expect(pricingStrategyFor("coating").id).toBe(workbookPricingStrategy.id);
    expect(pricingStrategyFor("fabrication_coating").id).toBe("workbook-costings");
    const labour = emptyLabour();
    labour.paint.normal = 4;
    const fab = priceQuote({ category: "fabrication", labour, materials: [], extrasNotAllowedFor: 0 });
    const coat = priceQuote({ category: "coating", labour, materials: [], extrasNotAllowedFor: 0 });
    expect(coat).toEqual(fab);
  });
});
