export const SCREEN_STATUSES = ["not_screened", "relevant", "rejected"] as const;
export type ScreenStatus = (typeof SCREEN_STATUSES)[number];

export const SCREEN_OVERRIDES = ["restored", "rejected"] as const;
export type ScreenOverride = (typeof SCREEN_OVERRIDES)[number];

export const SCREEN_CATEGORIES = [
  "equipment_supply",
  "installation",
  "servicing",
  "flooring_fitout",
  "premises",
  "not_a_fit",
] as const;
export type ScreenCategory = (typeof SCREEN_CATEGORIES)[number];

/** Matches the generated `screen_hidden` column. Restored wins, then a user reject, then the model. */
export function screenHidden(row: { screen_status?: string | null; screen_override?: string | null }) {
  if (row.screen_override === "rejected") return true;
  if (row.screen_override === "restored") return false;
  return row.screen_status === "rejected";
}
