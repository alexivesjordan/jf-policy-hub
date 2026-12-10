"use server";

import { revalidatePath } from "next/cache";
import { canEditRadar, requireRadarUser } from "@/features/radar/access";
import type { RadarActionState } from "@/features/radar/actions";
import { CUSTOMER_TYPE_OPTIONS } from "@/features/radar/labels";
import { prepareLoggedOutreach } from "@/features/radar/outreach";
import { messageFromError } from "@/lib/errors";
import { createClient } from "@/lib/supabase/server";

const UUID = /^[0-9a-f-]{36}$/i;
const HTTPS = /^https:\/\/\S+$/;
const EMAIL = /^[^@\s]+@[^@\s]+$/;

function fail(message: string): RadarActionState {
  return { ok: false, message };
}

async function editor() {
  const profile = await requireRadarUser();
  if (!canEditRadar(profile)) return { profile, denied: "You can view the radar. Editing needs sales edit." as const };
  return { profile, denied: null };
}

function refresh(id: string) {
  revalidatePath(`/sales/radar/${id}`);
}

function httpsOrEmpty(value: string, label: string) {
  const trimmed = value.trim();
  if (!trimmed) return { ok: true as const, value: null };
  if (!HTTPS.test(trimmed)) return { ok: false as const, message: `${label} needs an https link.` };
  return { ok: true as const, value: trimmed };
}

function listField(value: string) {
  return [...new Set(value.split(",").map((item) => item.trim()).filter(Boolean))].slice(0, 20);
}

export async function saveRadarCompany(_state: RadarActionState, formData: FormData): Promise<RadarActionState> {
  const gate = await editor();
  if (gate.denied) return fail(gate.denied);
  const id = String(formData.get("company_id") ?? "");
  const opportunityId = String(formData.get("opportunity_id") ?? "");
  if (!UUID.test(id) || !UUID.test(opportunityId)) return fail("That company is not available.");
  const website = httpsOrEmpty(String(formData.get("website") ?? ""), "Website");
  if (!website.ok) return fail(website.message);
  const customerType = String(formData.get("customer_type") ?? "").trim();
  if (customerType && !CUSTOMER_TYPE_OPTIONS.some((item) => item[0] === customerType)) return fail("Choose a customer type.");
  const supabase = await createClient();
  const saved = await supabase.from("radar_companies").update({
    website: website.value,
    sector: String(formData.get("sector") ?? "").trim() || null,
    business_type: String(formData.get("business_type") ?? "").trim() || null,
    customer_type: customerType || null,
    city: String(formData.get("city") ?? "").trim() || null,
    region: String(formData.get("region") ?? "").trim() || null,
    country: String(formData.get("country") ?? "").trim() || null,
  }).eq("id", id);
  if (saved.error) return fail(messageFromError(saved.error, "Could not save the company."));
  refresh(opportunityId);
  return { ok: true, message: "Saved." };
}

export async function saveRadarContact(_state: RadarActionState, formData: FormData): Promise<RadarActionState> {
  const gate = await editor();
  if (gate.denied) return fail(gate.denied);
  const opportunityId = String(formData.get("opportunity_id") ?? "");
  const companyId = String(formData.get("company_id") ?? "");
  const contactId = String(formData.get("contact_id") ?? "");
  if (!UUID.test(opportunityId)) return fail("That opportunity is not available.");
  const name = String(formData.get("name") ?? "").trim();
  if (name.length < 1 || name.length > 120) return fail("Name the contact.");
  const email = String(formData.get("email") ?? "").trim();
  if (email && !EMAIL.test(email)) return fail("That email is not usable.");
  const linkedin = httpsOrEmpty(String(formData.get("linkedin_url") ?? ""), "LinkedIn");
  if (!linkedin.ok) return fail(linkedin.message);
  const source = httpsOrEmpty(String(formData.get("source_url") ?? ""), "Source");
  if (!source.ok) return fail(source.message);
  const verification = String(formData.get("verification") ?? "unverified");
  if (!["verified", "named_only", "unverified"].includes(verification)) return fail("Choose a verification.");
  const row = {
    name,
    role: String(formData.get("role") ?? "").trim() || null,
    email: email || null,
    phone: String(formData.get("phone") ?? "").trim() || null,
    linkedin_url: linkedin.value,
    source_url: source.value,
    verification,
    is_decision_maker: formData.get("is_decision_maker") === "on",
    origin: "manual",
  };
  const supabase = await createClient();
  if (contactId) {
    if (!UUID.test(contactId)) return fail("That contact is not available.");
    const existing = await supabase.from("radar_contacts").select("origin").eq("id", contactId).maybeSingle();
    if (existing.error || !existing.data) return fail("That contact is not available.");
    if ((existing.data as { origin?: string }).origin !== "manual") return fail("A feed contact stays as it was published.");
    const saved = await supabase.from("radar_contacts").update(row).eq("id", contactId);
    if (saved.error) return fail(messageFromError(saved.error, "Could not save the contact."));
  } else {
    const saved = await supabase.from("radar_contacts").insert({
      ...row,
      opportunity_id: opportunityId,
      company_id: UUID.test(companyId) ? companyId : null,
      created_by: gate.profile.id,
    });
    if (saved.error) return fail(messageFromError(saved.error, "Could not add the contact."));
  }
  refresh(opportunityId);
  return { ok: true, message: "Saved." };
}

export async function deleteRadarContact(opportunityId: string, contactId: string): Promise<RadarActionState> {
  const gate = await editor();
  if (gate.denied) return fail(gate.denied);
  if (!UUID.test(opportunityId) || !UUID.test(contactId)) return fail("That contact is not available.");
  const supabase = await createClient();
  const existing = await supabase.from("radar_contacts").select("origin").eq("id", contactId).maybeSingle();
  if (existing.error || !existing.data) return fail("That contact is not available.");
  if ((existing.data as { origin?: string }).origin !== "manual") return fail("A feed contact stays as it was published.");
  const saved = await supabase.from("radar_contacts").delete().eq("id", contactId);
  if (saved.error) return fail(messageFromError(saved.error, "Could not delete the contact."));
  refresh(opportunityId);
  return { ok: true, message: "Deleted." };
}

export async function saveRadarRoute(_state: RadarActionState, formData: FormData): Promise<RadarActionState> {
  const gate = await editor();
  if (gate.denied) return fail(gate.denied);
  const opportunityId = String(formData.get("opportunity_id") ?? "");
  const companyId = String(formData.get("company_id") ?? "");
  if (!UUID.test(opportunityId) || !UUID.test(companyId)) return fail("That company is not available.");
  const kind = String(formData.get("kind") ?? "");
  if (!["form", "email", "phone", "portal", "social"].includes(kind)) return fail("Choose a route.");
  const value = String(formData.get("value") ?? "").trim();
  if (value.length < 1 || value.length > 300) return fail("Add the route.");
  const supabase = await createClient();
  const saved = await supabase.from("radar_contact_routes").insert({
    company_id: companyId,
    kind,
    value,
    note: String(formData.get("note") ?? "").trim() || null,
    origin: "manual",
  });
  if (saved.error) return fail(messageFromError(saved.error, "Could not add the route."));
  refresh(opportunityId);
  return { ok: true, message: "Saved." };
}

export async function deleteRadarRoute(opportunityId: string, routeId: string): Promise<RadarActionState> {
  const gate = await editor();
  if (gate.denied) return fail(gate.denied);
  if (!UUID.test(opportunityId) || !UUID.test(routeId)) return fail("That route is not available.");
  const supabase = await createClient();
  const existing = await supabase.from("radar_contact_routes").select("origin").eq("id", routeId).maybeSingle();
  if ((existing.data as { origin?: string } | null)?.origin !== "manual") return fail("A feed route stays as it was published.");
  const saved = await supabase.from("radar_contact_routes").delete().eq("id", routeId);
  if (saved.error) return fail(messageFromError(saved.error, "Could not delete the route."));
  refresh(opportunityId);
  return { ok: true, message: "Deleted." };
}

export async function saveRadarResearch(_state: RadarActionState, formData: FormData): Promise<RadarActionState> {
  const gate = await editor();
  if (gate.denied) return fail(gate.denied);
  const id = String(formData.get("opportunity_id") ?? "");
  if (!UUID.test(id)) return fail("That opportunity is not available.");
  const row = {
    opportunity_id: id,
    summary: String(formData.get("summary") ?? "").slice(0, 4000),
    buying_signal: String(formData.get("buying_signal") ?? "").slice(0, 2000),
    next_action: String(formData.get("next_action") ?? "").slice(0, 2000),
    messaging_angle: String(formData.get("messaging_angle") ?? "").slice(0, 2000),
    personalisation_hook: String(formData.get("personalisation_hook") ?? "").slice(0, 2000),
    equipment_verified: listField(String(formData.get("equipment_verified") ?? "")),
    equipment_inferred: listField(String(formData.get("equipment_inferred") ?? "")),
    product_fit: listField(String(formData.get("product_fit") ?? "")),
    objections: String(formData.get("objections") ?? "").slice(0, 2000),
    incumbent_supplier: String(formData.get("incumbent_supplier") ?? "").slice(0, 200),
    evidence_quote: String(formData.get("evidence_quote") ?? "").slice(0, 2000),
    research_notes: String(formData.get("research_notes") ?? "").slice(0, 8000),
  };
  const supabase = await createClient();
  const existing = await supabase.from("radar_research").select("opportunity_id").eq("opportunity_id", id).maybeSingle();
  const saved = existing.data
    ? await supabase.from("radar_research").update(row).eq("opportunity_id", id)
    : await supabase.from("radar_research").insert(row);
  if (saved.error) return fail(messageFromError(saved.error, "Could not save the research."));
  refresh(id);
  return { ok: true, message: "Saved." };
}

export async function verifyOpportunity(id: string): Promise<RadarActionState> {
  const gate = await editor();
  if (gate.denied) return fail(gate.denied);
  if (!UUID.test(id)) return fail("That opportunity is not available.");
  const supabase = await createClient();
  const saved = await supabase.from("radar_opportunities").update({
    last_verified_at: new Date().toISOString(),
    last_verified_by: gate.profile.id,
    needs_reverification: false,
  }).eq("id", id);
  if (saved.error) return fail(messageFromError(saved.error, "Could not verify the opportunity."));
  refresh(id);
  return { ok: true, message: "Verified." };
}

export async function saveOutreachDraft(_state: RadarActionState, formData: FormData): Promise<RadarActionState> {
  const gate = await editor();
  if (gate.denied) return fail(gate.denied);
  const id = String(formData.get("opportunity_id") ?? "");
  if (!UUID.test(id)) return fail("That opportunity is not available.");
  const subject = String(formData.get("subject") ?? "").trim().slice(0, 200);
  const body = String(formData.get("body") ?? "").slice(0, 8000);
  const supabase = await createClient();
  const existing = await supabase.from("radar_outreach_drafts").select("opportunity_id").eq("opportunity_id", id).maybeSingle();
  const row = { opportunity_id: id, subject, body, updated_by: gate.profile.id };
  const saved = existing.data
    ? await supabase.from("radar_outreach_drafts").update(row).eq("opportunity_id", id)
    : await supabase.from("radar_outreach_drafts").insert(row);
  if (saved.error) return fail(messageFromError(saved.error, "Could not save the draft."));
  refresh(id);
  return { ok: true, message: "Saved." };
}

export async function logOutreachAsSent(_state: RadarActionState, formData: FormData): Promise<RadarActionState> {
  const gate = await editor();
  if (gate.denied) return fail(gate.denied);
  const id = String(formData.get("opportunity_id") ?? "");
  if (!UUID.test(id)) return fail("That opportunity is not available.");
  const prepared = prepareLoggedOutreach({
    channel: String(formData.get("channel") ?? ""),
    subject: String(formData.get("subject") ?? ""),
    body: String(formData.get("body") ?? ""),
  });
  if (!prepared.ok) return fail(prepared.message);
  const supabase = await createClient();
  const logged = await supabase.from("radar_outreach_log").insert({
    opportunity_id: id,
    channel: prepared.log.channel,
    subject: prepared.log.subject,
    body: prepared.log.body,
    logged_by: gate.profile.id,
  });
  if (logged.error) return fail(messageFromError(logged.error, "Could not log the message."));
  const current = await supabase.from("radar_opportunities").select("outreach_status").eq("id", id).maybeSingle();
  if ((current.data as { outreach_status?: string } | null)?.outreach_status === "not_contacted") {
    await supabase.from("radar_opportunities").update({ outreach_status: "contacted" }).eq("id", id);
  }
  refresh(id);
  return { ok: true, message: "Logged." };
}
