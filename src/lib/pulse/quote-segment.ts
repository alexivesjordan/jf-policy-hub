import type { AccessAnswers } from "@/lib/installs/access-answers";
import type { AccessPriceLine } from "@/lib/installs/access-price";

const SEGMENTS = ["independent", "franchisee", "trade", "big_corporate"] as const;

export type SalesSegment = (typeof SEGMENTS)[number];

export function isSalesSegment(value: string): value is SalesSegment {
  return (SEGMENTS as readonly string[]).includes(value);
}

/** The rep's choice is the segment. It replaces whatever was stored for that customer. */
export function resolveQuoteSegment(chosen: string) {
  const segment = chosen.trim();
  if (!isSalesSegment(segment)) return { segment: "" as const, needsChoice: true, remember: false };
  return { segment, needsChoice: false, remember: true };
}

export function canLoadQuote(orderNumber: string, segment: string, hasQuotePdf = false) {
  if (!isSalesSegment(segment)) return false;
  return hasQuotePdf || orderNumber.trim().length > 0;
}

export const ACCESS_QUOTE_REASON = "Answer access questions to quote";

/** Both quote buttons use the same gate. A PDF stands in for a typed order number. */
export function quoteButtons(input: {
  orderNumber: string;
  segment: string;
  hasPdf: boolean;
  accessReady: boolean;
  pending: "jordan" | "subcontractor" | null;
}) {
  const ready = input.pending == null && canLoadQuote(input.orderNumber, input.segment, input.hasPdf);
  const enabled = ready && input.accessReady;
  return {
    jordan: { enabled, label: input.pending === "jordan" ? "Calculating…" : "Jordan quote" },
    subcontractor: { enabled, label: input.pending === "subcontractor" ? "Drafting" : "Subcontractor quote" },
    reason: ready && !input.accessReady ? ACCESS_QUOTE_REASON : null,
  };
}

/** Real failures only. Asking for a segment is a control, not an error. */
export function quoteFailureText(result: { ok: boolean; message?: string } | null) {
  if (!result || result.ok) return null;
  const message = result.message?.trim();
  return message || "Could not price that order.";
}

/** The sales page returns the price. Flags, lines, and the build stay off this object. */
export function salesInstallResult(view: {
  customerPrice: number | null;
  quoteNumber: string;
  customerName: string;
  postcode: string;
}) {
  return {
    customerPrice: view.customerPrice,
    quoteNumber: view.quoteNumber,
    customerName: view.customerName,
    postcode: view.postcode,
    showCost: false as const,
  };
}

type ServicePrice = {
  annualPm: number;
  twiceYearlyPm: number;
  extendedWarrantyOneOff: number;
  annualBundleYear1: number | null;
  twiceBundleYear1: number | null;
};

/** Fields the install quote page actually draws. Anything else on the input is dropped. */
export function salesOrderActionResult(input: {
  ok: boolean;
  message: string;
  needsSegment: boolean;
  quoteNumber: string;
  customerName: string;
  postcode: string;
  /** Delivery or customer address that supplied the postcode. */
  addressNote?: string;
  /** The postcode box is shown so a missing delivery postcode can be typed. */
  needsPostcode?: boolean;
  /** PDF postcode, pre-filled and editable. */
  postcodeEditable?: boolean;
  customerPrice: number | null;
  savedQuoteId?: string;
  contactEmail?: string | null;
  /** True only when a Cin7 sale was read and it had no customer email. */
  missingCin7Email?: boolean;
  /** True when the price includes a build line that has no stored time. No line list. */
  hasUnpricedBuildLines?: boolean;
  /** Sales-safe reasons the price is provisional. No product names. */
  provisionalNotes?: string[];
  access?: AccessAnswers;
  kit?: string[];
  /** Internal cost lines. Omitted for a rep who cannot see the breakdown. */
  accessLines?: AccessPriceLine[];
  installDays?: number;
  localSite?: boolean;
  service?: {
    id: string | null;
    quoteNumber: string;
    customerName: string;
    rateVersion: string;
    prices?: { name: string; prices?: Partial<ServicePrice> | null }[] | null;
    missingLines?: { sku: string; description: string }[];
  } | null;
}) {
  const service = input.service
    ? {
        id: input.service.id,
        quoteNumber: input.service.quoteNumber,
        customerName: input.service.customerName,
        rateVersion: input.service.rateVersion,
        missingLines: input.service.missingLines ?? [],
        prices: (input.service.missingLines?.length ? [] : input.service.prices ?? []).map((site) => ({
          name: site.name,
          prices: {
            annualPm: site.prices?.annualPm ?? 0,
            twiceYearlyPm: site.prices?.twiceYearlyPm ?? 0,
            extendedWarrantyOneOff: site.prices?.extendedWarrantyOneOff ?? 0,
            annualBundleYear1: site.prices?.annualBundleYear1 ?? null,
            twiceBundleYear1: site.prices?.twiceBundleYear1 ?? null,
          },
        })),
      }
    : null;
  return {
    ok: input.ok,
    message: input.message,
    needsSegment: input.needsSegment,
    needsPostcode: input.needsPostcode === true,
    postcodeEditable: input.postcodeEditable === true,
    quoteNumber: input.quoteNumber,
    customerName: input.customerName,
    postcode: input.postcode,
    quote: input.needsSegment
      ? undefined
      : {
          customerPrice: input.customerPrice,
          quoteNumber: input.quoteNumber,
          customerName: input.customerName,
          postcode: input.postcode,
          addressNote: input.addressNote?.trim() || "",
          savedQuoteId: input.savedQuoteId,
          contactEmail: input.contactEmail?.trim() || null,
          missingCin7Email: input.missingCin7Email === true && !input.contactEmail?.trim(),
          hasUnpricedBuildLines: input.hasUnpricedBuildLines === true,
          provisionalNotes: (input.provisionalNotes ?? []).filter((note) => note.trim()),
          installDays: input.installDays ?? 1,
          localSite: input.localSite === true,
          service,
        },
    ...(input.access ? { access: input.access } : {}),
    ...(input.kit ? { kit: input.kit } : {}),
    ...(input.accessLines ? { accessLines: input.accessLines } : {}),
  };
}
