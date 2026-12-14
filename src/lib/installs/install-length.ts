import { isLongCarry, type AccessAnswers } from "@/lib/installs/access-answers";

/**
 * PLACEHOLDER access hours. The machine hours already come from the install pricer.
 * Alex tunes these on pricing settings. They are not a new rate card.
 */
export const INSTALL_LENGTH_PLACEHOLDERS = {
  hoursPerDay: 8,
  floorHours: 0.5,
  stepHours: 0.05,
  longCarryHours: 1,
} as const;

export type InstallLengthRates = {
  hoursPerDay: number;
  /** Wall-clock hours per floor when the lift is not suitable. */
  floorHours: number;
  stepHours: number;
  longCarryHours: number;
};

function positive(value: number, fallback: number) {
  return Number.isFinite(value) && value > 0 ? value : fallback;
}

function nonNegative(value: number) {
  return Number.isFinite(value) && value > 0 ? value : 0;
}

/** On-site days. Starts from the pricer's day count, then adds access hours. */
export function estimateInstallDays(input: {
  siteDays: number;
  onSiteHours: number;
  answers: AccessAnswers | null;
  longCarryThresholdM: number;
  rates: InstallLengthRates;
}): number {
  const hoursPerDay = positive(input.rates.hoursPerDay, INSTALL_LENGTH_PLACEHOLDERS.hoursPerDay);
  let extra = 0;
  const answers = input.answers;
  if (answers?.groundFloor === "no") {
    const floors = answers.floorLevel ?? 0;
    const steps = answers.steps ?? 0;
    if (answers.equipmentLift !== "yes") extra += floors * nonNegative(input.rates.floorHours);
    extra += steps * nonNegative(input.rates.stepHours);
  }
  if (answers && isLongCarry(answers, input.longCarryThresholdM)) {
    extra += nonNegative(input.rates.longCarryHours);
  }
  const fromHours = Math.ceil((Math.max(0, input.onSiteHours) + extra) / hoursPerDay - 1e-9);
  const pricedDays = Math.max(1, Math.trunc(input.siteDays) || 1);
  return Math.max(pricedDays, fromHours || 1);
}
