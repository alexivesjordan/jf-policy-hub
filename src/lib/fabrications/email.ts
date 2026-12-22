import { categoryLabel, type QuoteCategory } from "./types";
import { materialLineTotal, priceQuote } from "./pricing";
import type { CustomerQuoteView, LabourHours, MaterialLine, QuoteTotals } from "./types";
import { OVERTIME_BANDS, WORK_TYPES } from "./types";

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function isValidCustomerEmail(value: string | null | undefined) {
  return EMAIL.test((value ?? "").trim());
}

export function customerQuoteView(input: {
  quoteNumber: string;
  customerName: string;
  description: string;
  category: QuoteCategory;
  labour: LabourHours;
  materials: MaterialLine[];
}): CustomerQuoteView {
  const totals = priceQuote({
    category: input.category,
    labour: input.labour,
    materials: input.materials,
    extrasNotAllowedFor: 0,
  });
  return {
    business: "Jordan Metalwork",
    quoteNumber: input.quoteNumber,
    customerName: input.customerName,
    description: input.description,
    category: input.category,
    materials: input.materials
      .filter((line) => line.description.trim() || line.qty || line.unitCost)
      .map((line) => ({
        description: line.description.trim() || (line.misc ? "MISC" : "Materials"),
        qty: line.qty,
        lineTotal: materialLineTotal(line),
      })),
    labourSummary: WORK_TYPES.map((workType) => {
      const hours = OVERTIME_BANDS.reduce((sum, band) => sum + (input.labour[workType]?.[band] || 0), 0);
      return { workType, hours };
    }).filter((row) => row.hours > 0),
    totalExVat: totals.totalExVat,
    vat: totals.vat,
    totalIncVat: totals.totalIncVat,
  };
}

const INTERNAL_KEYS = ["labourCost", "markup", "profit", "extrasNotAllowedFor", "labourSell"] as const;

export function customerPayloadHasInternalFigures(payload: unknown) {
  const text = JSON.stringify(payload).toLowerCase();
  return INTERNAL_KEYS.some((key) => text.includes(key.toLowerCase()))
    || text.includes("extras not allowed")
    || text.includes("labour cost");
}

export function quoteEmailBodies(view: CustomerQuoteView) {
  const lines = [
    `${view.business}`,
    `Quote ${view.quoteNumber}`,
    view.customerName,
    view.description,
    categoryLabel(view.category),
    "",
    ...view.materials.map((line) => `${line.description} × ${line.qty}: £${line.lineTotal.toFixed(2)}`),
    "",
    `Total ex VAT: £${view.totalExVat.toFixed(2)}`,
    `VAT: £${view.vat.toFixed(2)}`,
    `Total inc VAT: £${view.totalIncVat.toFixed(2)}`,
  ];
  const text = lines.join("\n");
  const html = `<p><strong>${view.business}</strong></p>
<p>Quote ${view.quoteNumber}<br>${escapeHtml(view.customerName)}<br>${escapeHtml(view.description)}</p>
<ul>${view.materials.map((line) => `<li>${escapeHtml(line.description)} × ${line.qty}: £${line.lineTotal.toFixed(2)}</li>`).join("")}</ul>
<p>Total ex VAT: £${view.totalExVat.toFixed(2)}<br>VAT: £${view.vat.toFixed(2)}<br>Total inc VAT: £${view.totalIncVat.toFixed(2)}</p>`;
  return { subject: `${view.business} quote ${view.quoteNumber}`, text, html };
}

export function readyToCollectBodies(input: { quoteNumber: string; customerName: string; description: string }) {
  const text = [
    "Jordan Metalwork",
    `Job ${input.quoteNumber} is ready to collect.`,
    input.customerName,
    input.description,
  ].join("\n");
  const html = `<p><strong>Jordan Metalwork</strong></p><p>Job ${escapeHtml(input.quoteNumber)} is ready to collect.</p><p>${escapeHtml(input.customerName)}<br>${escapeHtml(input.description)}</p>`;
  return { subject: `Jordan Metalwork ${input.quoteNumber} ready to collect`, text, html };
}

export function redactInternalTotals(totals: QuoteTotals) {
  return {
    totalExVat: totals.totalExVat,
    vat: totals.vat,
    totalIncVat: totals.totalIncVat,
  };
}

function escapeHtml(value: string) {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}
