export const STAGES = ["to_qualify", "to_bid", "bid_submitted", "no_bid", "won", "lost"] as const;
export type Stage = (typeof STAGES)[number];

export const STAGE_LABEL: Record<Stage, string> = {
  to_qualify: "To qualify",
  to_bid: "To bid",
  bid_submitted: "Bid submitted",
  no_bid: "No bid",
  won: "Won",
  lost: "Lost",
};

export const OPEN_STAGES: Stage[] = ["to_qualify", "to_bid", "bid_submitted"];

export const SOURCE_KINDS = ["manual", "radar", "portal"] as const;
export type SourceKind = (typeof SOURCE_KINDS)[number];

export const SOURCE_LABEL: Record<SourceKind, string> = {
  manual: "Manual",
  radar: "Radar",
  portal: "Portal",
};

export const LIBRARY_STATUSES = ["missing", "draft", "current"] as const;
export type LibraryStatus = (typeof LIBRARY_STATUSES)[number];
export type LibraryDisplayStatus = LibraryStatus | "expiring";

export const LIBRARY_STATUS_LABEL: Record<LibraryDisplayStatus, string> = {
  missing: "Missing",
  draft: "Draft",
  current: "Current",
  expiring: "Expiring",
};

export const LIBRARY_GROUPS = [
  ["policies", "Policies"],
  ["credentials", "Company credentials"],
  ["subcontractors", "Subcontractors"],
  ["finance", "Finance and lease partner pack"],
  ["references", "Reference contracts"],
  ["compliance", "Product compliance and service"],
  ["social-value", "Added value and social value"],
] as const;

export type LibraryGroup = (typeof LIBRARY_GROUPS)[number][0];

export function isStage(value: string): value is Stage {
  return (STAGES as readonly string[]).includes(value);
}

export function isSourceKind(value: string): value is SourceKind {
  return (SOURCE_KINDS as readonly string[]).includes(value);
}

export function isLibraryGroup(value: string): value is LibraryGroup {
  return LIBRARY_GROUPS.some(([key]) => key === value);
}

export function groupLabel(key: string) {
  return LIBRARY_GROUPS.find(([value]) => value === key)?.[1] ?? key;
}
