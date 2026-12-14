import { isLongCarry, metresFromDistance, type AccessAnswers } from "@/lib/installs/access-answers";
import { roundMoney } from "@/lib/pricer/rates";

/**
 * PLACEHOLDER rates. Alex tunes these on install pricing settings.
 * They are internal cost, added before the segment markup.
 */
export const ACCESS_PRICE_PLACEHOLDERS = {
  floorUplift: 40,
  stepUplift: 8,
  longCarryThresholdM: 25,
  longCarryUplift: 75,
} as const;

export type AccessPriceRates = {
  floorUplift: number;
  stepUplift: number;
  longCarryThresholdM: number;
  longCarryUplift: number;
};

export type AccessPriceLine = {
  id: "floors" | "steps" | "long_carry";
  label: string;
  amount: number;
};

export type AccessAdjustments = {
  lines: AccessPriceLine[];
  total: number;
};

function moneyLabel(amount: number) {
  return `£${roundMoney(amount).toFixed(2).replace(/\.00$/, "")}`;
}

function nonNegative(value: number) {
  return Number.isFinite(value) && value > 0 ? value : 0;
}

/** One pure price. Ground floor and a short on-site carry add nothing. */
export function accessPriceAdjustments(answers: AccessAnswers, rates: AccessPriceRates): AccessAdjustments {
  const lines: AccessPriceLine[] = [];
  const floorRate = nonNegative(rates.floorUplift);
  const stepRate = nonNegative(rates.stepUplift);
  const carryRate = nonNegative(rates.longCarryUplift);
  const threshold = Number.isFinite(rates.longCarryThresholdM) && rates.longCarryThresholdM > 0
    ? rates.longCarryThresholdM
    : ACCESS_PRICE_PLACEHOLDERS.longCarryThresholdM;

  if (answers.groundFloor === "no") {
    const floors = answers.floorLevel ?? 0;
    const steps = answers.steps ?? 0;
    const lift = answers.equipmentLift === "yes";
    if (!lift && floors > 0 && floorRate > 0) {
      lines.push({
        id: "floors",
        label: `Floors above ground · ${floors} × ${moneyLabel(floorRate)}`,
        amount: roundMoney(floors * floorRate),
      });
    }
    if (steps > 0 && stepRate > 0) {
      lines.push({
        id: "steps",
        label: `Steps · ${steps} × ${moneyLabel(stepRate)}`,
        amount: roundMoney(steps * stepRate),
      });
    }
  }

  if (carryRate > 0 && isLongCarry(answers, threshold)) {
    const metres = answers.parking === "yes" ? metresFromDistance(answers.distance) : null;
    lines.push({
      id: "long_carry",
      label: answers.parking === "no" || metres == null
        ? "Long carry · no on-site parking"
        : `Long carry · ${metres} m over ${threshold} m`,
      amount: roundMoney(carryRate),
    });
  }

  return {
    lines,
    total: roundMoney(lines.reduce((sum, line) => sum + line.amount, 0)),
  };
}

type Costed = {
  cost: number | null;
  customerPrice: number | null;
  markup: number | null;
  minJobCharge: number | null;
  blockedReason?: string | null;
  breakdown: { siteCost: number; accessLines?: { label: string; amount: number }[] } | null;
};

/** Adds the uplift to internal cost, then applies the same markup and minimum charge. */
export function applyAccessCost<T extends Costed>(result: T, adjustments: AccessAdjustments): T {
  if (result.blockedReason || result.cost == null || result.customerPrice == null || adjustments.total <= 0) {
    return result;
  }
  const cost = roundMoney(result.cost + adjustments.total);
  const markup = result.markup ?? 0;
  const marked = cost * (1 + markup);
  const customerPrice = roundMoney(result.minJobCharge != null ? Math.max(marked, result.minJobCharge) : marked);
  const next: T = {
    ...result,
    cost,
    customerPrice,
    breakdown: result.breakdown
      ? {
          ...result.breakdown,
          siteCost: roundMoney(result.breakdown.siteCost + adjustments.total),
          accessLines: adjustments.lines,
        }
      : result.breakdown,
  };
  return next;
}
