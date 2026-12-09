import type { SupabaseClient } from "@supabase/supabase-js";
import { shortHeadline } from "@/features/radar/headline";
import { storedPlace } from "@/features/radar/identity";
import { SCORE_VERSION, scoreOpportunity } from "@/features/radar/scoring";
import type { RadarScoringConfig } from "@/features/radar/types";

export type StoredOpportunity = {
  id: string;
  source: string | null;
  title: string | null;
  description: string | null;
  headline: string | null;
  buyer: string | null;
  lpa: string | null;
  place: string | null;
  site_address: string | null;
  project_status: string | null;
  value_amount: number | null;
  expected_date: string | null;
  deadline: string | null;
  contact_name: string | null;
  contact_email: string | null;
  contact_phone: string | null;
  cpv_codes: string[] | null;
  decision_status: string | null;
};

const COLUMNS = "id, source, title, description, headline, buyer, lpa, place, site_address, project_status, value_amount, expected_date, deadline, contact_name, contact_email, contact_phone, cpv_codes, decision_status";

function text(value: unknown) {
  return typeof value === "string" ? value : null;
}

function codes(value: unknown) {
  return Array.isArray(value) ? value.filter((item): item is string => typeof item === "string") : [];
}

export function recomputeFields(row: StoredOpportunity, config: RadarScoringConfig) {
  const planning = row.source === "planit" || row.source === "planindex";
  const headline = planning
    ? shortHeadline({ title: row.title, description: row.description, source: row.source, place: row.place || row.lpa })
    : (row.headline?.trim() || row.title?.trim() || "Opportunity");
  const place = planning ? storedPlace(row.site_address, row.lpa) : row.place;
  const scored = scoreOpportunity({
    title: row.title ?? "",
    description: row.description ?? "",
    buyer: row.buyer ?? "",
    cpvCodes: codes(row.cpv_codes),
    valueAmount: row.value_amount,
    decisionStatus: row.decision_status,
    projectStatus: row.project_status,
    expectedDate: row.expected_date,
    deadline: row.deadline,
    source: row.source,
    contactName: row.contact_name,
    contactEmail: row.contact_email,
    contactPhone: row.contact_phone,
  }, config);
  return {
    headline,
    place,
    score: scored.score,
    match_reasons: scored.reasons,
    score_factors: scored.factors,
    score_version: SCORE_VERSION,
  };
}

export async function recomputeStoredOpportunities(admin: SupabaseClient, config: RadarScoringConfig, limit = 80) {
  const { data, error } = await admin
    .from("radar_opportunities")
    .select(COLUMNS)
    .or(`score_version.is.null,score_version.neq.${SCORE_VERSION}`)
    .order("id", { ascending: true })
    .limit(limit);
  if (error) throw new Error("Could not read opportunities to rescore.");
  const rows = (data ?? []) as Record<string, unknown>[];
  let updated = 0;
  for (const raw of rows) {
    const id = text(raw.id);
    if (!id) continue;
    const next = recomputeFields({
      id,
      source: text(raw.source),
      title: text(raw.title),
      description: text(raw.description),
      headline: text(raw.headline),
      buyer: text(raw.buyer),
      lpa: text(raw.lpa),
      place: text(raw.place),
      site_address: text(raw.site_address),
      project_status: text(raw.project_status),
      value_amount: raw.value_amount == null ? null : Number(raw.value_amount),
      expected_date: text(raw.expected_date),
      deadline: text(raw.deadline),
      contact_name: text(raw.contact_name),
      contact_email: text(raw.contact_email),
      contact_phone: text(raw.contact_phone),
      cpv_codes: codes(raw.cpv_codes),
      decision_status: text(raw.decision_status),
    }, config);
    const saved = await admin.from("radar_opportunities").update(next).eq("id", id);
    if (saved.error) throw new Error("Could not rescore an opportunity.");
    updated += 1;
  }
  const left = await admin
    .from("radar_opportunities")
    .select("id", { count: "exact", head: true })
    .or(`score_version.is.null,score_version.neq.${SCORE_VERSION}`);
  return { updated, remaining: Math.max(0, left.count ?? 0) };
}
