export const HEADLINE_LIMIT = 80;

function squash(value: string | null | undefined) {
  return (value ?? "").replace(/\s+/g, " ").trim();
}

export function clipWords(value: string, max = HEADLINE_LIMIT) {
  const text = squash(value);
  if (text.length <= max) return text;
  const cut = text.slice(0, max - 1);
  const space = cut.lastIndexOf(" ");
  const base = space > 24 ? cut.slice(0, space) : cut;
  return `${base.trim()}…`;
}

function tidyUse(value: string) {
  return squash(value)
    .replace(/^(?:the|existing|a|an|accessible|proposed|new)\s+/i, "")
    .replace(/\s+(?:at|in|on|for|with)\b.*$/i, "")
    .replace(/[,;].*$/, "")
    .trim();
}

function planningHeadline(text: string) {
  const body = text.replace(/^(?:full\s+)?planning permission\.?\s*/i, "").trim();
  const change = body.match(/change of use(?:\s+of)?(?:\s+the)?(?:\s+existing)?\s+(.+?)\s+to\s+(?:form\s+)?(?:an?\s+)?(.+?)(?:\.|$)/i);
  if (change) {
    const from = tidyUse(change[1] ?? "");
    const to = tidyUse(change[2] ?? "");
    if (from && to) return `Change of use: ${from} to ${to}`;
  }
  if (/\bdemolition\b/i.test(body) && /\b(gym|fitness|leisure)\b/i.test(body)) return "Demolition of a gym";
  if (/\b(?:closure|closing)\b/i.test(body) && /\b(gym|fitness|leisure)\b/i.test(body)) return "Closure of a gym";
  return null;
}

/** A one-line headline. PlanIt descriptions stay in the summary. */
export function shortHeadline(input: {
  title?: string | null;
  description?: string | null;
  source?: string | null;
  place?: string | null;
}) {
  const description = squash(input.description);
  const title = squash(input.title);
  const planning = input.source === "planit" || input.source === "planindex";
  const sourceText = planning ? (description || title) : (title || description);
  if (!sourceText) return "Opportunity";
  if (!planning) return sourceText.length <= HEADLINE_LIMIT ? sourceText : clipWords(sourceText);
  const built = planningHeadline(sourceText);
  if (built && squash(built).toLowerCase() !== sourceText.toLowerCase()) return clipWords(built);
  if (sourceText.length <= HEADLINE_LIMIT) return sourceText;
  return clipWords(sourceText);
}
