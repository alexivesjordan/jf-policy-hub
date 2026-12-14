"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { canEditRadar, requireRadarUser } from "@/features/radar/access";
import { datesFromOcds } from "@/features/tenders/timeline";
import { mimeForName, safeStorageName } from "@/features/tenders/library";
import { isLibraryGroup, isSourceKind, isStage, type LibraryStatus, type SourceKind, type Stage } from "@/features/tenders/model";
import { messageFromError } from "@/lib/errors";
import { createClient } from "@/lib/supabase/server";

export type TenderActionState = { ok: boolean; message: string; id?: string } | null;

const UUID = /^[0-9a-f-]{36}$/i;
const DAY = /^\d{4}-\d{2}-\d{2}$/;

function fail(message: string): TenderActionState {
  return { ok: false, message };
}

async function editor() {
  const profile = await requireRadarUser();
  if (!canEditRadar(profile)) return { denied: "Editing needs sales edit." as const };
  return { denied: null };
}

function day(value: FormDataEntryValue | null) {
  const text = String(value ?? "").trim();
  if (!text) return null;
  if (!DAY.test(text)) return undefined;
  return text;
}

function money(value: FormDataEntryValue | null) {
  const text = String(value ?? "").replace(/[£,\s]/g, "");
  if (!text) return null;
  const amount = Number(text);
  if (!Number.isFinite(amount) || amount < 0 || amount > 999_999_999_999) return undefined;
  return Math.round(amount * 100) / 100;
}

function refresh(id?: string) {
  revalidatePath("/sales/tenders");
  revalidatePath("/sales/radar");
  if (id) {
    revalidatePath(`/sales/tenders/${id}`);
    revalidatePath(`/sales/radar/${id}`);
  }
}

export async function saveTender(_state: TenderActionState, formData: FormData): Promise<TenderActionState> {
  const gate = await editor();
  if (gate.denied) return fail(gate.denied);
  const id = String(formData.get("id") ?? "");
  const editing = Boolean(id);
  if (editing && !UUID.test(id)) return fail("That tender is not available.");
  const name = String(formData.get("name") ?? "").trim();
  if (!name || name.length > 300) return fail("Name is required.");
  const buyer = String(formData.get("buyer") ?? "").trim();
  if (buyer.length > 250) return fail("Buyer is too long.");
  const stageRaw = String(formData.get("stage") ?? "");
  if (!isStage(stageRaw)) return fail("Choose a stage.");
  const assigneeRaw = String(formData.get("assignee_id") ?? "");
  if (assigneeRaw && !UUID.test(assigneeRaw)) return fail("Choose a sales colleague.");
  const value = money(formData.get("potential_value"));
  if (value === undefined) return fail("Check the potential value.");
  const submission = day(formData.get("submission_deadline"));
  const clarification = day(formData.get("clarification_deadline"));
  const award = day(formData.get("award_date"));
  const start = day(formData.get("contract_start"));
  const end = day(formData.get("contract_end"));
  if ([submission, clarification, award, start, end].some((item) => item === undefined)) return fail("Check the dates.");
  const notes = String(formData.get("outcome_notes") ?? "").trim();
  if (notes.length > 4000) return fail("Outcome notes are too long.");
  const sourceRaw = String(formData.get("source_kind") ?? "manual");
  if (!isSourceKind(sourceRaw) || sourceRaw === "radar") {
    if (!editing) return fail("Choose Manual or a portal link.");
  }
  const sourceUrl = String(formData.get("source_url") ?? "").trim();
  if (sourceUrl && !/^https:\/\//.test(sourceUrl)) return fail("The source link must start with https://.");

  const supabase = await createClient();
  let sourceKind: SourceKind = sourceRaw === "portal" ? "portal" : "manual";
  let radarId: string | null = null;
  if (editing) {
    const existing = await supabase.from("tenders").select("source_kind, radar_opportunity_id").eq("id", id).maybeSingle();
    const row = existing.data as { source_kind?: string; radar_opportunity_id?: string | null } | null;
    if (existing.error || !row) return fail("That tender is not available.");
    if (row.source_kind === "radar") {
      sourceKind = "radar";
      radarId = row.radar_opportunity_id ?? null;
    }
  }
  if (sourceKind === "portal" && !sourceUrl) return fail("A portal source needs an https link.");

  const payload = {
    name,
    buyer,
    stage: stageRaw as Stage,
    assignee_id: assigneeRaw || null,
    potential_value: value,
    submission_deadline: submission,
    clarification_deadline: clarification,
    award_date: award,
    contract_start: start,
    contract_end: end,
    source_kind: sourceKind,
    source_url: sourceUrl || null,
    radar_opportunity_id: radarId,
    outcome_notes: notes || null,
  };
  const saved = editing
    ? await supabase.from("tenders").update(payload).eq("id", id).select("id").maybeSingle()
    : await supabase.from("tenders").insert(payload).select("id").maybeSingle();
  if (saved.error || !saved.data) return fail(messageFromError(saved.error, "The tender could not be saved."));
  const savedId = (saved.data as { id?: string }).id ?? id;
  refresh(savedId);
  if (radarId) refresh(radarId);
  if (!editing && savedId) redirect(`/sales/tenders/${savedId}`);
  return { ok: true, message: "Saved.", id: savedId };
}

export async function deleteTender(id: string): Promise<TenderActionState> {
  const gate = await editor();
  if (gate.denied) return fail(gate.denied);
  if (!UUID.test(id)) return fail("That tender is not available.");
  const supabase = await createClient();
  const existing = await supabase.from("tenders").select("radar_opportunity_id").eq("id", id).maybeSingle();
  const radarId = (existing.data as { radar_opportunity_id?: string | null } | null)?.radar_opportunity_id ?? null;
  const removed = await supabase.from("tenders").delete().eq("id", id);
  if (removed.error) return fail(messageFromError(removed.error, "The tender could not be deleted."));
  refresh(id);
  if (radarId) refresh(radarId);
  return { ok: true, message: "Deleted." };
}

export async function trackInTenders(opportunityId: string): Promise<TenderActionState> {
  const gate = await editor();
  if (gate.denied) return fail(gate.denied);
  if (!UUID.test(opportunityId)) return fail("That opportunity is not available.");
  const supabase = await createClient();
  const loaded = await supabase
    .from("radar_opportunities")
    .select("id, title, buyer, value_amount, value_currency, deadline, expected_award_date, published_at, url, owner_id, opportunity_type, kind, raw_payload")
    .eq("id", opportunityId)
    .maybeSingle();
  if (loaded.error || !loaded.data) return fail("That opportunity is not available.");
  const row = loaded.data as {
    id: string;
    title: string;
    buyer: string | null;
    value_amount: number | string | null;
    value_currency: string | null;
    deadline: string | null;
    expected_award_date: string | null;
    url: string | null;
    owner_id: string | null;
    opportunity_type: string;
    kind: string;
    raw_payload: unknown;
  };
  if (row.opportunity_type !== "tender" || row.kind !== "tender") return fail("Only a tender notice can be tracked.");
  const existing = await supabase.from("tenders").select("id").eq("radar_opportunity_id", opportunityId).maybeSingle();
  const existingId = (existing.data as { id?: string } | null)?.id;
  if (existingId) return { ok: true, message: "Already tracked.", id: existingId };

  const raw = datesFromOcds(row.raw_payload);
  const currency = row.value_currency && /^[A-Z]{3}$/.test(row.value_currency) ? row.value_currency : "GBP";
  const amount = row.value_amount == null || row.value_amount === "" ? null : Number(row.value_amount);
  const payload = {
    name: (row.title || "Untitled notice").slice(0, 300),
    buyer: (row.buyer || "").slice(0, 250),
    stage: "to_qualify" as Stage,
    assignee_id: row.owner_id,
    potential_value: amount != null && Number.isFinite(amount) ? amount : null,
    currency,
    submission_deadline: row.deadline?.slice(0, 10) ?? raw.close,
    clarification_deadline: raw.clarification,
    award_date: row.expected_award_date?.slice(0, 10) ?? raw.award,
    contract_start: raw.start,
    contract_end: raw.expiry,
    source_kind: "radar" as const,
    source_url: row.url,
    radar_opportunity_id: row.id,
  };
  let saved = await supabase.from("tenders").insert(payload).select("id").maybeSingle();
  if (saved.error && /sales colleague/i.test(saved.error.message ?? "")) {
    saved = await supabase.from("tenders").insert({ ...payload, assignee_id: null }).select("id").maybeSingle();
  }
  if (saved.error?.code === "23505") {
    const again = await supabase.from("tenders").select("id").eq("radar_opportunity_id", opportunityId).maybeSingle();
    const id = (again.data as { id?: string } | null)?.id;
    if (id) return { ok: true, message: "Already tracked.", id };
  }
  if (saved.error || !saved.data) return fail(messageFromError(saved.error, "The tender could not be created."));
  const id = (saved.data as { id: string }).id;
  refresh(id);
  refresh(opportunityId);
  return { ok: true, message: "Tracked in Tenders.", id };
}

export async function setTenderLibrary(tenderId: string, itemIds: string[]): Promise<TenderActionState> {
  const gate = await editor();
  if (gate.denied) return fail(gate.denied);
  if (!UUID.test(tenderId) || itemIds.some((id) => !UUID.test(id))) return fail("That link is not available.");
  const supabase = await createClient();
  const unique = [...new Set(itemIds)];
  const removed = await supabase.from("tender_library_links").delete().eq("tender_id", tenderId);
  if (removed.error) return fail(messageFromError(removed.error, "The library links could not be saved."));
  if (unique.length) {
    const inserted = await supabase.from("tender_library_links").insert(unique.map((library_item_id) => ({ tender_id: tenderId, library_item_id })));
    if (inserted.error) return fail(messageFromError(inserted.error, "The library links could not be saved."));
  }
  refresh(tenderId);
  return { ok: true, message: "Saved." };
}

const LIBRARY_STATUS: LibraryStatus[] = ["missing", "draft", "current"];

export async function saveLibraryItem(_state: TenderActionState, formData: FormData): Promise<TenderActionState> {
  const gate = await editor();
  if (gate.denied) return fail(gate.denied);
  const id = String(formData.get("id") ?? "");
  const editing = Boolean(id);
  if (editing && !UUID.test(id)) return fail("That document is not available.");
  const group = String(formData.get("group_key") ?? "");
  if (!isLibraryGroup(group)) return fail("Choose a group.");
  const title = String(formData.get("title") ?? "").trim();
  if (!title || title.length > 200) return fail("Title is required.");
  const status = String(formData.get("status") ?? "");
  if (!LIBRARY_STATUS.includes(status as LibraryStatus)) return fail("Choose a status.");
  const ownerRaw = String(formData.get("owner_id") ?? "");
  if (ownerRaw && !UUID.test(ownerRaw)) return fail("Choose a sales colleague.");
  const review = day(formData.get("review_date"));
  const expiry = day(formData.get("expiry_date"));
  if (review === undefined || expiry === undefined) return fail("Check the dates.");
  const notes = String(formData.get("notes") ?? "").trim();
  if (notes.length > 4000) return fail("Notes are too long.");
  const link = String(formData.get("link_url") ?? "").trim();
  if (link && !/^https:\/\//.test(link)) return fail("The link must start with https://.");
  const file = formData.get("file");
  const upload = file instanceof File && file.size > 0 ? file : null;
  if (upload) {
    if (upload.size > 20 * 1024 * 1024) return fail("The file must be 20 MB or smaller.");
    if (!mimeForName(safeStorageName(upload.name))) return fail("Use a PDF, Word, Excel, PNG, JPEG or text file.");
  }

  const supabase = await createClient();
  const payload = {
    group_key: group,
    title,
    status,
    owner_id: ownerRaw || null,
    review_date: review,
    expiry_date: expiry,
    notes: notes || null,
    link_url: link || null,
  };
  const saved = editing
    ? await supabase.from("bid_library_items").update(payload).eq("id", id).select("id, storage_path").maybeSingle()
    : await supabase.from("bid_library_items").insert(payload).select("id, storage_path").maybeSingle();
  if (saved.error || !saved.data) return fail(messageFromError(saved.error, "The document could not be saved."));
  const itemId = (saved.data as { id: string }).id;
  const previous = (saved.data as { storage_path?: string | null }).storage_path ?? null;
  const clear = String(formData.get("clear_file") ?? "") === "1";
  if (upload) {
    const fileName = safeStorageName(upload.name);
    const mime = mimeForName(fileName) ?? "application/octet-stream";
    const path = `${itemId}/${crypto.randomUUID().slice(0, 8)}-${fileName}`;
    const uploaded = await supabase.storage.from("bid-library").upload(path, await upload.arrayBuffer(), { contentType: mime, upsert: false });
    if (uploaded.error) {
      if (!editing) await supabase.from("bid_library_items").delete().eq("id", itemId);
      return fail("The file could not be stored.");
    }
    const linked = await supabase.from("bid_library_items").update({ storage_path: path, file_name: fileName }).eq("id", itemId);
    if (linked.error) {
      await supabase.storage.from("bid-library").remove([path]);
      return fail(messageFromError(linked.error, "The file could not be stored."));
    }
    if (previous && previous !== path) await supabase.storage.from("bid-library").remove([previous]);
  } else if (clear && previous) {
    const cleared = await supabase.from("bid_library_items").update({ storage_path: null, file_name: null }).eq("id", itemId);
    if (!cleared.error) await supabase.storage.from("bid-library").remove([previous]);
  }
  revalidatePath("/sales/tenders");
  return { ok: true, message: "Saved.", id: itemId };
}

export async function deleteLibraryItem(id: string): Promise<TenderActionState> {
  const gate = await editor();
  if (gate.denied) return fail(gate.denied);
  if (!UUID.test(id)) return fail("That document is not available.");
  const supabase = await createClient();
  const existing = await supabase.from("bid_library_items").select("storage_path, seed_key").eq("id", id).maybeSingle();
  const row = existing.data as { storage_path?: string | null; seed_key?: string | null } | null;
  if (row?.seed_key) return fail("This starter document stays in the library.");
  const removed = await supabase.from("bid_library_items").delete().eq("id", id);
  if (removed.error) return fail(messageFromError(removed.error, "The document could not be deleted."));
  if (row?.storage_path) await supabase.storage.from("bid-library").remove([row.storage_path]);
  revalidatePath("/sales/tenders");
  return { ok: true, message: "Deleted." };
}
