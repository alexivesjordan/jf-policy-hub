const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

export const KIND_OPTIONS = [
  ["tender", "Tender"],
  ["planning", "Planning"],
  ["new_opening", "New opening"],
  ["expansion", "Expansion"],
  ["new_development", "New development"],
  ["refurbishment", "Refurbishment"],
] as const;

export const PROJECT_STATUS_OPTIONS = [
  ["signal", "Signal"],
  ["planning_submitted", "Planning submitted"],
  ["planning_granted", "Planning granted"],
  ["premises_secured", "Premises secured"],
  ["fit_out", "Fit-out"],
  ["opening_soon", "Opening soon"],
  ["open", "Open"],
  ["tendering", "Tendering"],
  ["awarded", "Awarded"],
  ["unknown", "Unknown"],
] as const;

export const OUTREACH_OPTIONS = [
  ["not_contacted", "Not contacted"],
  ["contacted", "Contacted"],
  ["replied", "Replied"],
  ["meeting", "Meeting"],
  ["quoted", "Quoted"],
  ["won", "Won"],
  ["lost", "Lost"],
] as const;

export const SCREEN_CATEGORY_OPTIONS = [
  ["equipment_supply", "Equipment supply"],
  ["installation", "Installation"],
  ["servicing", "Servicing"],
  ["flooring_fitout", "Flooring and fit-out"],
  ["premises", "Premises"],
  ["not_a_fit", "Not a fit"],
] as const;

export const PIPELINE_OPTIONS = [
  ["new", "New"],
  ["worth_pursuing", "Worth pursuing"],
  ["dismissed", "Rejected"],
  ["pushed_to_hubspot", "Converted"],
] as const;

export const SOURCE_OPTIONS = [
  ["find-a-tender", "Find a Tender"],
  ["contracts-finder", "Contracts Finder"],
  ["planit", "PlanIt"],
  ["planindex", "PlanIndex"],
  ["companies-house", "Companies House"],
  ["news", "News"],
  ["operator-site", "Operator site"],
  ["import", "Import"],
  ["manual", "Manual"],
] as const;

export const CUSTOMER_TYPE_OPTIONS = [
  ["gym_operator", "Gym operator"],
  ["leisure_trust", "Leisure trust"],
  ["school", "School"],
  ["university", "University"],
  ["hotel", "Hotel"],
  ["corporate", "Corporate"],
  ["public_sector", "Public sector"],
  ["developer", "Developer"],
  ["other", "Other"],
] as const;

export const ACTIVITY_OPTIONS = [
  ["import", "Import"],
  ["research", "Research"],
  ["owner", "Owner"],
  ["outreach", "Outreach"],
  ["status", "Status"],
  ["note", "Note"],
  ["task", "Task"],
  ["verify", "Verify"],
  ["team", "Team"],
  ["message", "Message"],
] as const;

export function optionLabel(options: readonly (readonly [string, string])[], value: string | null | undefined) {
  if (!value) return "";
  return options.find((item) => item[0] === value)?.[1] ?? value.replaceAll("_", " ");
}

export function shortDate(value: string | null | undefined) {
  if (!value) return "";
  const day = value.slice(0, 10);
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(day);
  if (!match) return "";
  const month = MONTHS[Number(match[2]) - 1];
  if (!month) return "";
  return `${Number(match[3])} ${month} ${match[1]}`;
}

export function money(value: number | null | undefined) {
  if (value == null || !Number.isFinite(value)) return "";
  return new Intl.NumberFormat("en-GB", { style: "currency", currency: "GBP", maximumFractionDigits: 0 }).format(value);
}

export function moneyRange(low: number | null | undefined, high: number | null | undefined) {
  const left = money(low);
  const right = money(high);
  if (left && right && left !== right) return `${left}–${right}`;
  return left || right;
}

export function scoreBand(score: number) {
  if (score >= 80) return "hot";
  if (score >= 60) return "warm";
  return "cold";
}
