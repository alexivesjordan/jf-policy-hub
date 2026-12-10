export const HOVER_UTILITIES = [
  "interactive",
  "hover-surface",
  "hover-row",
  "hover-card",
  "hover-chip",
  "hover-tab",
  "hover-link",
] as const;

export const HOVER_PRIMITIVES = new Set([
  "Button",
  "TextLink",
  "TableRow",
  "TabsTrigger",
  "DropdownMenuItem",
  "SelectItem",
  "SelectTrigger",
  "Toggle",
  "ToggleGroupItem",
  "Badge",
]);

export function classHasHover(className: string) {
  if (/\bhover:/.test(className)) return true;
  const tokens = className.split(/\s+/);
  return HOVER_UTILITIES.some((name) => tokens.includes(name));
}

export function suggestedHover(tag: string, className: string) {
  if (/underline/.test(className) && !/rounded-full/.test(className)) return "hover-link";
  if (/rounded-full/.test(className)) return "hover-chip";
  if (/rounded-(?:xl|2xl|3xl)/.test(className) && /border|block|flex/.test(className)) return "hover-card";
  if (tag === "tr") return "hover-row";
  return "hover-surface";
}
