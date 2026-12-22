export const QUOTE_CATEGORIES = ["fabrication", "fabrication_coating", "coating"] as const;
export type QuoteCategory = (typeof QUOTE_CATEGORIES)[number];

export const JOB_KINDS = ["external", "internal"] as const;
export type JobKind = (typeof JOB_KINDS)[number];

export const QUOTE_STATUSES = ["draft", "sent", "approved", "converted"] as const;
export type QuoteStatus = (typeof QUOTE_STATUSES)[number];

export const PRIORITIES = ["low", "normal", "high", "urgent"] as const;
export type Priority = (typeof PRIORITIES)[number];

export const WORK_TYPES = ["folding", "workshop", "paint", "assembly", "fitness"] as const;
export type WorkType = (typeof WORK_TYPES)[number];

export const OVERTIME_BANDS = ["normal", "saturday_t15", "saturday_2t", "sunday_2t"] as const;
export type OvertimeBand = (typeof OVERTIME_BANDS)[number];

export const JOB_STAGES = [
  "approved",
  "materials_ordered",
  "fabrication",
  "coating",
  "handover_area",
  "booked_in_or_collected",
] as const;
export type JobStage = (typeof JOB_STAGES)[number];

export type LabourHours = Record<WorkType, Record<OvertimeBand, number>>;

export type MaterialLine = {
  id: string;
  description: string;
  qty: number;
  unitCost: number;
  misc?: boolean;
};

export type QuotePricingInput = {
  category: QuoteCategory;
  labour: LabourHours;
  materials: MaterialLine[];
  extrasNotAllowedFor: number;
};

export type QuoteTotals = {
  materials: number;
  markup: number;
  labourSell: number;
  labourCost: number;
  extrasNotAllowedFor: number;
  totalExVat: number;
  vat: number;
  totalIncVat: number;
  profit: number;
};

export type CustomerQuoteView = {
  business: "Jordan Metalwork";
  quoteNumber: string;
  customerName: string;
  description: string;
  category: QuoteCategory;
  materials: { description: string; qty: number; lineTotal: number }[];
  labourSummary: { workType: WorkType; hours: number }[];
  totalExVat: number;
  vat: number;
  totalIncVat: number;
};

export function emptyLabour(): LabourHours {
  return {
    folding: { normal: 0, saturday_t15: 0, saturday_2t: 0, sunday_2t: 0 },
    workshop: { normal: 0, saturday_t15: 0, saturday_2t: 0, sunday_2t: 0 },
    paint: { normal: 0, saturday_t15: 0, saturday_2t: 0, sunday_2t: 0 },
    assembly: { normal: 0, saturday_t15: 0, saturday_2t: 0, sunday_2t: 0 },
    fitness: { normal: 0, saturday_t15: 0, saturday_2t: 0, sunday_2t: 0 },
  };
}

export function formatQuoteNumber(sequence: number) {
  return `JFQ-${String(sequence).padStart(4, "0")}`;
}

export function categoryLabel(category: QuoteCategory) {
  if (category === "fabrication") return "Fabrication only";
  if (category === "fabrication_coating") return "Fabrication + Powder Coating";
  return "Powder Coating only";
}

export function stageLabel(stage: JobStage) {
  if (stage === "approved") return "Approved";
  if (stage === "materials_ordered") return "Materials ordered";
  if (stage === "fabrication") return "Fabrication";
  if (stage === "coating") return "Powder coating";
  if (stage === "handover_area") return "Handover area";
  return "Booked in or collected";
}

export function priorityLabel(priority: Priority) {
  return priority.slice(0, 1).toUpperCase() + priority.slice(1);
}
