import {
  OVERTIME_BANDS,
  WORK_TYPES,
  emptyLabour,
  type LabourHours,
  type MaterialLine,
  type OvertimeBand,
  type QuoteCategory,
  type QuotePricingInput,
  type QuoteTotals,
  type WorkType,
} from "./types";

/** Sell rates per hour from the Jordan Metalwork Costings sheet. */
export const SELL_RATES: Record<WorkType, number> = {
  folding: 45,
  workshop: 60,
  paint: 45,
  assembly: 45,
  fitness: 45,
};

export const OVERTIME_MULTIPLIER: Record<OvertimeBand, number> = {
  normal: 1,
  saturday_t15: 1.5,
  saturday_2t: 2,
  sunday_2t: 2,
};

/** Trade labour cost per hour. Lad rows from the old sheet are not used. */
export const TRADE_COST: Record<OvertimeBand, number> = {
  normal: 22,
  saturday_t15: 33,
  saturday_2t: 44,
  sunday_2t: 44,
};

export const MATERIALS_MARKUP = 0.25;
export const VAT_RATE = 0.2;

export type PricingStrategy = {
  id: string;
  labourSell: (labour: LabourHours) => number;
  labourCost: (labour: LabourHours) => number;
};

function money(value: number) {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

function hoursOf(labour: LabourHours, workType: WorkType, band: OvertimeBand) {
  const value = labour[workType]?.[band];
  return Number.isFinite(value) ? Math.max(0, Number(value)) : 0;
}

/** Workbook labour sell, with overtime treated as hours. */
export function workbookLabourSell(labour: LabourHours) {
  let total = 0;
  for (const workType of WORK_TYPES) {
    for (const band of OVERTIME_BANDS) {
      total += SELL_RATES[workType] * hoursOf(labour, workType, band) * OVERTIME_MULTIPLIER[band];
    }
  }
  return money(total);
}

/**
 * Trade cost for every work type.
 * Workshop overtime is hours, not the spreadsheet day multipliers 8 / 4 / 12.
 */
export function workbookLabourCost(labour: LabourHours) {
  let total = 0;
  for (const workType of WORK_TYPES) {
    for (const band of OVERTIME_BANDS) {
      total += TRADE_COST[band] * hoursOf(labour, workType, band);
    }
  }
  return money(total);
}

/** Phase 1 uses the workbook formula for fabrication and powder coating. */
export const workbookPricingStrategy: PricingStrategy = {
  id: "workbook-costings",
  labourSell: workbookLabourSell,
  labourCost: workbookLabourCost,
};

/**
 * Isolated so a later powder + oven formula can replace this without rewriting quotes.
 * Historical jobs keep the snapshot stored at conversion.
 */
export function pricingStrategyFor(category: QuoteCategory): PricingStrategy {
  void category;
  return workbookPricingStrategy;
}

export function materialLineTotal(line: MaterialLine) {
  const qty = Number.isFinite(line.qty) ? Math.max(0, line.qty) : 0;
  const unit = Number.isFinite(line.unitCost) ? Math.max(0, line.unitCost) : 0;
  return money(qty * unit);
}

export function materialsTotal(lines: MaterialLine[]) {
  return money(lines.reduce((sum, line) => sum + materialLineTotal(line), 0));
}

export function priceQuote(input: QuotePricingInput): QuoteTotals {
  const strategy = pricingStrategyFor(input.category);
  const labour = input.labour ?? emptyLabour();
  const materials = materialsTotal(input.materials ?? []);
  const markup = money(materials * MATERIALS_MARKUP);
  const labourSell = strategy.labourSell(labour);
  const labourCost = strategy.labourCost(labour);
  const extrasNotAllowedFor = money(Math.max(0, input.extrasNotAllowedFor || 0));
  const totalExVat = money(materials + markup + labourSell);
  const vat = money(totalExVat * VAT_RATE);
  const totalIncVat = money(totalExVat + vat);
  const profit = money(totalExVat - materials - labourCost - extrasNotAllowedFor);
  return {
    materials,
    markup,
    labourSell,
    labourCost,
    extrasNotAllowedFor,
    totalExVat,
    vat,
    totalIncVat,
    profit,
  };
}

export function labourHoursTotal(labour: LabourHours) {
  let total = 0;
  for (const workType of WORK_TYPES) {
    for (const band of OVERTIME_BANDS) total += hoursOf(labour, workType, band);
  }
  return total;
}
