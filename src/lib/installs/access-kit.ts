import { isLongCarry, type AccessAnswers } from "@/lib/installs/access-answers";

/**
 * Editable bring-list. Add a row to grow it.
 * PLACEHOLDER: stair protection starts above 6 steps. The long-carry row uses the pricing threshold.
 * Stair climber in the pricing engine is a crew resource for heavy kit, not this list.
 */
export const ACCESS_KIT_RULES = [
  { id: "narrow-access", item: "Protective coverings", when: "single_or_fire" },
  { id: "long-carry", item: "Pallet truck", when: "long_carry" },
  { id: "steps", item: "Stair protection", when: "steps_above", stepsAbove: 6 },
] as const;

export type AccessKitRule = (typeof ACCESS_KIT_RULES)[number];

export function kitForAccess(
  answers: AccessAnswers,
  longCarryThresholdM: number,
  rules: readonly AccessKitRule[] = ACCESS_KIT_RULES,
) {
  const items: string[] = [];
  for (const rule of rules) {
    if (rule.when === "single_or_fire" && (answers.accessPoint === "single_door" || answers.accessPoint === "fire_exit")) {
      items.push(rule.item);
    }
    if (rule.when === "long_carry" && isLongCarry(answers, longCarryThresholdM)) {
      items.push(rule.item);
    }
    if (rule.when === "steps_above") {
      const steps = answers.groundFloor === "no" ? answers.steps ?? 0 : 0;
      if (steps > rule.stepsAbove) items.push(rule.item);
    }
  }
  return items;
}
