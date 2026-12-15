export const QUOTE_CREATE_KINDS = [
  ["install", "Install quote"],
  ["ppm", "PPM & Warranty Quote"],
  ["combined", "Install, PPM & Warranty Quote"],
] as const;

export type QuoteCreateKind = (typeof QUOTE_CREATE_KINDS)[number][0];

export function quoteCreateKind(value: string): QuoteCreateKind | null {
  return QUOTE_CREATE_KINDS.some(([id]) => id === value) ? (value as QuoteCreateKind) : null;
}

/** Where a successful create goes. The price stays off the create modal. */
export function quoteCreateDestination(result: { ok: boolean; quoteId?: string | null }) {
  const id = result.quoteId?.trim() ?? "";
  if (!result.ok || !id) return null;
  return `/sales/quotes/${id}`;
}

export function quoteCreateLabel(kind: QuoteCreateKind) {
  return QUOTE_CREATE_KINDS.find(([id]) => id === kind)?.[1] ?? "Install quote";
}
