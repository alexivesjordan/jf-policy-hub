import { installOrServiceEligible, isFabricatorOnlyType } from "./routing";

export type Conflict = {
  kind: "install" | "leave" | "service" | "powder_coating" | "fabrication";
  label: string;
  priority?: "low" | "normal" | "high" | "urgent";
  promisedOn?: string | null;
};

export type ResourceRef = {
  id: string;
  name: string;
  resourceType: string;
};

const PRIORITY_RANK = { low: 1, normal: 2, high: 3, urgent: 4 } as const;

export function filterInstallOrServiceResources<T extends { resourceType: string }>(resources: T[]) {
  return resources.filter((resource) => installOrServiceEligible(resource.resourceType) && !isFabricatorOnlyType(resource.resourceType));
}

export function clashWarnings(conflicts: Conflict[]) {
  return conflicts.map((conflict) => {
    if (conflict.kind === "leave") return `${conflict.label} — away`;
    if (conflict.kind === "powder_coating") return `Powder coating: ${conflict.label}`;
    if (conflict.kind === "fabrication") return `Fabrication: ${conflict.label}`;
    if (conflict.kind === "service") return `Service visit: ${conflict.label}`;
    return `Install: ${conflict.label}`;
  });
}

export function higherPriorityOverlap(
  incoming: { priority: Conflict["priority"]; promisedOn?: string | null },
  existing: Conflict[],
) {
  const incomingRank = PRIORITY_RANK[incoming.priority ?? "normal"];
  return existing.filter((conflict) => {
    if (!conflict.promisedOn || !incoming.promisedOn) return false;
    const existingRank = PRIORITY_RANK[conflict.priority ?? "normal"];
    return incomingRank > existingRank;
  });
}

export function assignmentBlockedByAbsence(conflicts: Conflict[]) {
  return conflicts.some((conflict) => conflict.kind === "leave");
}
