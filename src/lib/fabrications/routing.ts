import { JOB_STAGES, type JobStage, type QuoteCategory } from "./types";

export const FABRICATION_ASSIGNEES = ["Adrian", "Steve"] as const;
export const COATING_ASSIGNEES = ["Lewis", "Christian"] as const;

export function stagesForCategory(category: QuoteCategory): JobStage[] {
  if (category === "coating") {
    return ["approved", "materials_ordered", "coating", "handover_area", "booked_in_or_collected"];
  }
  if (category === "fabrication") {
    return ["approved", "materials_ordered", "fabrication", "handover_area", "booked_in_or_collected"];
  }
  return [...JOB_STAGES];
}

export function firstShopStage(category: QuoteCategory): JobStage {
  return category === "coating" ? "coating" : "fabrication";
}

export function nextStage(category: QuoteCategory, current: JobStage): JobStage | null {
  const stages = stagesForCategory(category);
  const index = stages.indexOf(current);
  if (index < 0 || index === stages.length - 1) return null;
  return stages[index + 1] ?? null;
}

export function canMoveToStage(category: QuoteCategory, from: JobStage, to: JobStage) {
  return nextStage(category, from) === to;
}

export function assigneesForStage(stage: JobStage): readonly string[] {
  if (stage === "fabrication") return FABRICATION_ASSIGNEES;
  if (stage === "coating") return COATING_ASSIGNEES;
  return [];
}

export function isFabricatorOnlyType(resourceType: string) {
  return resourceType === "fabricator";
}

export function installOrServiceEligible(resourceType: string) {
  return resourceType === "installer" || resourceType === "helper" || resourceType === "driver";
}

export function conversionRoute(category: QuoteCategory) {
  if (category === "coating") {
    return { pipeline: "coating" as const, skipFabrication: true, assignees: COATING_ASSIGNEES };
  }
  return {
    pipeline: "fabrication" as const,
    skipFabrication: false,
    assignees: FABRICATION_ASSIGNEES,
    thenCoating: category === "fabrication_coating",
  };
}
