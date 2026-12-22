import { emptyLabour, type JobKind, type JobStage, type LabourHours, type MaterialLine, type Priority, type QuoteCategory, type QuoteStatus, type QuoteTotals } from "@/lib/fabrications/types";

export type FabQuote = {
  id: string;
  quote_number: string;
  quoted_by_name: string;
  quoted_on: string;
  customer_name: string;
  customer_email: string | null;
  po_number: string | null;
  jordan_ref: string | null;
  description: string;
  promised_on: string | null;
  priority: Priority;
  notes: string | null;
  category: QuoteCategory;
  job_kind: JobKind;
  status: QuoteStatus;
  labour: LabourHours;
  materials: MaterialLine[];
  extras_not_allowed_for: number;
  totals: QuoteTotals | Record<string, never>;
  pricing_strategy: string;
  sent_at: string | null;
  converted_job_id: string | null;
};

export type FabJob = {
  id: string;
  quote_id: string;
  quote_number: string;
  customer_name: string;
  customer_email: string | null;
  po_number: string | null;
  jordan_ref: string | null;
  description: string;
  promised_on: string | null;
  priority: Priority;
  notes: string | null;
  category: QuoteCategory;
  job_kind: JobKind;
  stage: JobStage;
  assignee_resource_id: string | null;
  snapshot: unknown;
  handover_confirmed_at: string | null;
  handover_confirmed_by: string | null;
  ready_email_sent_at: string | null;
};

export type FabResource = { id: string; name: string; resourceType: string };

export type FabEvent = { id: string; from_stage: string | null; to_stage: string; note: string | null; created_at: string; actor_name?: string | null };
export type FabNote = { id: string; body: string; created_at: string; actor_name?: string | null };

export function asLabour(value: unknown): LabourHours {
  const base = emptyLabour();
  if (!value || typeof value !== "object") return base;
  const row = value as Record<string, Record<string, number>>;
  for (const work of Object.keys(base) as (keyof LabourHours)[]) {
    for (const band of Object.keys(base[work]) as (keyof LabourHours[typeof work])[]) {
      const n = Number(row[work]?.[band] ?? 0);
      base[work][band] = Number.isFinite(n) ? n : 0;
    }
  }
  return base;
}

export function asMaterials(value: unknown): MaterialLine[] {
  if (!Array.isArray(value)) return [];
  return value.flatMap((item, index) => {
    if (!item || typeof item !== "object") return [];
    const row = item as Record<string, unknown>;
    return [{
      id: String(row.id ?? index),
      description: String(row.description ?? ""),
      qty: Number(row.qty ?? 0) || 0,
      unitCost: Number(row.unitCost ?? row.unit_cost ?? 0) || 0,
      misc: row.misc === true,
    }];
  });
}
