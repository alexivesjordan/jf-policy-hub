"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { moduleAllows } from "@/lib/access";
import { getCurrentProfile } from "@/lib/auth";
import { deliverPulseEmail } from "@/lib/email/deliver";
import { isFixtureMode } from "@/lib/env";
import { customerQuoteView, isValidCustomerEmail, quoteEmailBodies, readyToCollectBodies } from "@/lib/fabrications/email";
import { priceQuote, pricingStrategyFor } from "@/lib/fabrications/pricing";
import { type JobStage, type Priority, type QuoteCategory } from "@/lib/fabrications/types";
import { createClient } from "@/lib/supabase/server";
import { asLabour, asMaterials } from "./model";
import { loadFabQuote } from "./queries";
import {
  fixtureApprove,
  fixtureAssign,
  fixtureConvert,
  fixtureMarkReady,
  fixtureMarkSent,
  fixtureMove,
  fixtureNote,
  fixtureSaveQuote,
  fixtureJob,
} from "./fixture-store";

async function requireEdit() {
  const profile = await getCurrentProfile();
  if (!profile || !moduleAllows(profile, "fabrications", "edit")) throw new Error("app: You cannot edit Fabrications.");
  return profile;
}

function refresh() {
  revalidatePath("/fabrications");
  revalidatePath("/fabrications/quotes");
  revalidatePath("/fabrications/jobs");
  revalidatePath("/fabrications/fabrication");
  revalidatePath("/fabrications/coating");
}

export async function saveFabQuote(formData: FormData) {
  const profile = await requireEdit();
  const labour = asLabour(JSON.parse(String(formData.get("labour") || "{}")));
  const materials = asMaterials(JSON.parse(String(formData.get("materials") || "[]")));
  const category = String(formData.get("category") || "fabrication") as QuoteCategory;
  const extras = Number(formData.get("extras") || 0);
  const totals = priceQuote({ category, labour, materials, extrasNotAllowedFor: extras });
  const payload = {
    id: String(formData.get("id") || "") || undefined,
    quotedByName: profile.full_name || profile.email,
    quotedOn: String(formData.get("quotedOn") || ""),
    customerName: String(formData.get("customerName") || "").trim(),
    customerEmail: String(formData.get("customerEmail") || "").trim(),
    poNumber: String(formData.get("poNumber") || "").trim(),
    jordanRef: String(formData.get("jordanRef") || "").trim(),
    description: String(formData.get("description") || "").trim(),
    promisedOn: String(formData.get("promisedOn") || ""),
    priority: String(formData.get("priority") || "normal") as Priority,
    notes: String(formData.get("notes") || ""),
    category,
    jobKind: String(formData.get("jobKind") || "external"),
    labour,
    materials,
    extrasNotAllowedFor: extras,
    totals,
    pricingStrategy: pricingStrategyFor(category).id,
  };
  if (!payload.customerName) throw new Error("app: Enter a customer name.");
  if (isFixtureMode()) {
    const saved = fixtureSaveQuote({
      id: payload.id,
      quoted_by_name: payload.quotedByName,
      quoted_on: payload.quotedOn,
      customer_name: payload.customerName,
      customer_email: payload.customerEmail || null,
      po_number: payload.poNumber || null,
      jordan_ref: payload.jordanRef || null,
      description: payload.description,
      promised_on: payload.promisedOn || null,
      priority: payload.priority,
      notes: payload.notes || null,
      category: payload.category,
      job_kind: payload.jobKind as "external" | "internal",
      labour,
      materials,
      extras_not_allowed_for: extras,
    });
    refresh();
    redirect(`/fabrications/quotes/${saved.id}`);
  }
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("fab_save_quote", { p_quote: payload });
  if (error) throw new Error(error.message);
  refresh();
  redirect(`/fabrications/quotes/${(data as { id: string }).id}`);
}

export async function sendFabQuote(formData: FormData) {
  await requireEdit();
  const id = String(formData.get("id") || "");
  const loaded = await loadFabQuote(id);
  if (!loaded) throw new Error("app: That quote was not found.");
  const email = loaded.customer_email || "";
  if (!isValidCustomerEmail(email)) throw new Error("app: Enter a valid customer email.");
  const view = customerQuoteView({
    quoteNumber: loaded.quote_number,
    customerName: loaded.customer_name,
    description: loaded.description,
    category: loaded.category,
    labour: loaded.labour,
    materials: loaded.materials,
  });
  const bodies = quoteEmailBodies(view);
  const sent = await deliverPulseEmail({ to: email, subject: bodies.subject, template: "fab_quote", text: bodies.text, html: bodies.html });
  if (isFixtureMode()) fixtureMarkSent(id, email, sent.status);
  else {
    const supabase = await createClient();
    const { error } = await supabase.rpc("fab_mark_quote_sent", { p_id: id, p_recipient: email, p_status: sent.status, p_detail: null });
    if (error) throw new Error(error.message);
  }
  refresh();
}

export async function approveFabQuote(formData: FormData) {
  await requireEdit();
  const id = String(formData.get("id") || "");
  const po = String(formData.get("po") || "");
  const note = String(formData.get("note") || "");
  const promised = String(formData.get("promised") || "");
  if (isFixtureMode()) fixtureApprove(id, po, note, promised);
  else {
    const supabase = await createClient();
    const { error } = await supabase.rpc("fab_approve_quote", { p_id: id, p_po: po, p_note: note, p_promised: promised || null });
    if (error) throw new Error(error.message);
  }
  refresh();
}

export async function convertFabQuote(formData: FormData) {
  await requireEdit();
  const id = String(formData.get("id") || "");
  let jobId = "";
  if (isFixtureMode()) jobId = fixtureConvert(id).id;
  else {
    const supabase = await createClient();
    const { data, error } = await supabase.rpc("fab_convert_quote", { p_id: id });
    if (error) throw new Error(error.message);
    jobId = (data as { id: string }).id;
  }
  refresh();
  redirect(`/fabrications/jobs/${jobId}`);
}

export async function assignFabJob(formData: FormData) {
  await requireEdit();
  const jobId = String(formData.get("jobId") || "");
  const resourceId = String(formData.get("resourceId") || "");
  if (isFixtureMode()) fixtureAssign(jobId, resourceId);
  else {
    const supabase = await createClient();
    const { error } = await supabase.rpc("fab_assign_job", { p_job: jobId, p_resource: resourceId });
    if (error) throw new Error(error.message);
  }
  refresh();
}

export async function moveFabJob(formData: FormData) {
  await requireEdit();
  const jobId = String(formData.get("jobId") || "");
  const stage = String(formData.get("stage") || "") as JobStage;
  const note = String(formData.get("note") || "");
  const handover = String(formData.get("handover") || "") === "yes";
  if (isFixtureMode()) fixtureMove(jobId, stage, note, handover);
  else {
    const supabase = await createClient();
    const { error } = await supabase.rpc("fab_move_job", { p_job: jobId, p_stage: stage, p_note: note, p_handover: handover });
    if (error) throw new Error(error.message);
  }
  refresh();
}

export async function addFabNote(formData: FormData) {
  await requireEdit();
  const jobId = String(formData.get("jobId") || "");
  const body = String(formData.get("body") || "").trim();
  if (!body) return;
  if (isFixtureMode()) fixtureNote(jobId, body);
  else {
    const supabase = await createClient();
    const { error } = await supabase.rpc("fab_add_note", { p_job: jobId, p_body: body });
    if (error) throw new Error(error.message);
  }
  refresh();
}

export async function sendReadyEmail(formData: FormData) {
  await requireEdit();
  const jobId = String(formData.get("jobId") || "");
  const detail = isFixtureMode() ? fixtureJob(jobId) : await (async () => {
    const supabase = await createClient();
    const { data, error } = await supabase.rpc("fab_job_detail", { p_job: jobId });
    if (error) throw new Error(error.message);
    return data as { job: { customer_email: string | null; quote_number: string; customer_name: string; description: string; job_kind: string; stage: string; handover_confirmed_at: string | null; ready_email_sent_at: string | null } };
  })();
  const job = detail?.job;
  if (!job) throw new Error("app: That job was not found.");
  if (job.job_kind !== "external") throw new Error("app: Ready-to-collect email is for external customers.");
  if (job.stage !== "handover_area" || !job.handover_confirmed_at) throw new Error("app: Confirm handover first.");
  if (job.ready_email_sent_at) throw new Error("app: The ready-to-collect email was already sent.");
  if (!isValidCustomerEmail(job.customer_email)) throw new Error("app: Enter a valid customer email.");
  const bodies = readyToCollectBodies({ quoteNumber: job.quote_number, customerName: job.customer_name, description: job.description });
  const sent = await deliverPulseEmail({ to: job.customer_email!, subject: bodies.subject, template: "fab_ready", text: bodies.text, html: bodies.html });
  if (isFixtureMode()) fixtureMarkReady(jobId, job.customer_email!, sent.status);
  else {
    const supabase = await createClient();
    const { error } = await supabase.rpc("fab_mark_ready_email", { p_job: jobId, p_recipient: job.customer_email, p_status: sent.status, p_detail: null });
    if (error) throw new Error(error.message);
  }
  refresh();
}
