"use server";

import { revalidatePath } from "next/cache";
import { RATE_CATEGORIES } from "@/lib/pricer/rate-card";
import { getOfficeContext } from "@/features/operations/queries";
import { canAdminOperations } from "@/lib/access";
import { requireOperationsUser } from "@/lib/auth";
import { messageFromError } from "@/lib/errors";
import { canOverrideRequirements } from "@/lib/pulse/requirements";
import type { ActionState } from "@/lib/action-state";
import { createClient } from "@/lib/supabase/server";

async function callRpc(fn: string, args: Record<string, unknown>) {
  const supabase = await createClient();
  const { error } = await supabase.rpc(fn, args);
  if (error) throw new Error(messageFromError(error, "That could not be saved."));
}

function requiredText(formData: FormData, name: string, label: string, max = 500) {
  const value = String(formData.get(name) ?? "").trim();
  if (!value || value.length > max) throw new Error(`Add ${label}.`);
  return value;
}

function percentToFraction(raw: FormDataEntryValue | null, label: string) {
  const text = String(raw ?? "").trim();
  if (!text) throw new Error(`Enter ${label}.`);
  const value = Number(text);
  if (!Number.isFinite(value)) throw new Error(`Enter ${label} as a number.`);
  return Math.round((value / 100) * 10000) / 10000;
}

function optionalPercent(raw: FormDataEntryValue | null, label: string) {
  const text = String(raw ?? "").trim();
  if (!text) return null;
  const value = Number(text);
  if (!Number.isFinite(value)) throw new Error(`Enter ${label} as a number, or leave it blank.`);
  return Math.round((value / 100) * 10000) / 10000;
}

function optionalMoney(raw: FormDataEntryValue | null, label: string) {
  const text = String(raw ?? "").trim();
  if (!text) return null;
  const value = Number(text);
  if (!Number.isFinite(value)) throw new Error(`Enter ${label} as a number, or leave it blank.`);
  return value;
}

function optionalPositive(raw: FormDataEntryValue | null, label: string) {
  const text = String(raw ?? "").trim();
  if (!text) return null;
  const value = Number(text);
  if (!Number.isFinite(value) || value <= 0) throw new Error(`Enter ${label} as a number above zero, or leave it blank.`);
  return value;
}

function requiredNumber(raw: FormDataEntryValue | null, label: string) {
  const text = String(raw ?? "").trim();
  const value = Number(text);
  if (!text || !Number.isFinite(value)) throw new Error(`Enter ${label} as a number.`);
  return value;
}

export async function savePricing(_state: ActionState, formData: FormData): Promise<ActionState> {
  await requireOperationsUser();
  try {
    await callRpc("orbit_save_pricing", {
      p_markup_independent: percentToFraction(formData.get("markupIndependent"), "the independent markup"),
      p_markup_franchisee: percentToFraction(formData.get("markupFranchisee"), "the franchisee markup"),
      p_markup_trade: percentToFraction(formData.get("markupTrade"), "the trade markup"),
      p_markup_big_corporate: percentToFraction(formData.get("markupCorporate"), "the corporate markup"),
      p_min_job_charge: optionalMoney(formData.get("minJobCharge"), "the minimum job charge"),
      p_margin_floor_pct: optionalPercent(formData.get("marginFloor"), "the margin floor"),
      p_custom_deposit_fraction: percentToFraction(formData.get("depositPercent"), "the custom deposit"),
      p_large_order_threshold: requiredNumber(formData.get("largeOrder"), "the large-order threshold"),
      p_variation_rounding_hours: requiredNumber(formData.get("roundingHours"), "the variation rounding"),
      p_change_reason: requiredText(formData, "reason", "a short reason"),
      p_sled_track_width_m: optionalPositive(formData.get("sledTrackWidth"), "the sled track width"),
      p_sled_base_minutes: requiredNumber(formData.get("sledBaseMinutes"), "the sled track base minutes"),
      p_sled_base_length_m: requiredNumber(formData.get("sledBaseLength"), "the sled track base length"),
      p_sled_extra_minutes_per_m: requiredNumber(formData.get("sledExtraMinutes"), "the extra minutes per metre"),
      p_access_floor_uplift: requiredNumber(formData.get("accessFloorUplift"), "the floor uplift"),
      p_access_step_uplift: requiredNumber(formData.get("accessStepUplift"), "the step uplift"),
      p_access_long_carry_threshold_m: requiredNumber(formData.get("accessLongCarryThreshold"), "the long-carry threshold"),
      p_access_long_carry_uplift: requiredNumber(formData.get("accessLongCarryUplift"), "the long-carry uplift"),
      p_install_hours_per_day: requiredNumber(formData.get("installHoursPerDay"), "the hours in an install day"),
      p_install_floor_hours: requiredNumber(formData.get("installFloorHours"), "the hours per floor"),
      p_install_step_hours: requiredNumber(formData.get("installStepHours"), "the hours per step"),
      p_install_long_carry_hours: requiredNumber(formData.get("installLongCarryHours"), "the long-carry hours"),
      p_local_max_miles: requiredNumber(formData.get("localMaxMiles"), "the local mileage"),
    });
    revalidatePath("/operations/settings");
    return { ok: true, message: "Saved a new pricing version. The previous version is unchanged." };
  } catch (error) {
    return { ok: false, message: error instanceof Error ? error.message : "Could not save pricing." };
  }
}

export async function saveRateCard(_state: ActionState, formData: FormData): Promise<ActionState> {
  await requireOperationsUser();
  try {
    const ids = formData.getAll("rateId").map(String);
    const grounds = formData.getAll("ground");
    const uppers = formData.getAll("upper");
    const categories: Record<string, { ground: number; upper: number }> = {};
    ids.forEach((id, index) => {
      if (!RATE_CATEGORIES.some(([key]) => key === id)) return;
      const ground = Number(grounds[index]);
      const upper = Number(uppers[index]);
      if (!Number.isFinite(ground) || ground < 0 || !Number.isFinite(upper) || upper < 0) {
        throw new Error("Enter each rate as a number from zero.");
      }
      categories[id] = { ground, upper };
    });
    const number = (name: string, label: string) => {
      const value = Number(String(formData.get(name) ?? "").trim());
      if (!Number.isFinite(value) || value < 0) throw new Error(`Enter ${label} as a number from zero.`);
      return value;
    };
    await callRpc("orbit_save_rate_card", {
      p_card: {
        categories,
        travelFlat: number("travelFlat", "the travel flat"),
        travelIncludedMiles: number("travelIncludedMiles", "the included miles"),
        travelPerMile: number("travelPerMile", "the mileage rate"),
        hotelPerPersonNight: number("hotelPerPersonNight", "the hotel rate"),
        hotelDriveHours: number("hotelDriveHours", "the hotel drive hours"),
        hotelDayHours: number("hotelDayHours", "the hotel day hours"),
        rigMaterials: number("rigMaterials", "the rig materials"),
        bolting: number("bolting", "the bolting charge"),
      },
      p_reason: requiredText(formData, "reason", "a short reason"),
    });
    revalidatePath("/operations/settings");
    revalidatePath("/sales/quotes");
    return { ok: true, message: "Saved a new rate card. The previous version is unchanged." };
  } catch (error) {
    return { ok: false, message: error instanceof Error ? error.message : "Could not save the rate card." };
  }
}

const PROFILE_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function saveInstallNotifyRecipients(_state: ActionState, formData: FormData): Promise<ActionState> {
  const profile = await requireOperationsUser();
  if (!canAdminOperations(profile)) return { ok: false, message: "You cannot edit install notifications." };
  const ids = [...new Set(formData.getAll("profileId").map((value) => String(value)).filter((id) => PROFILE_ID.test(id)))];
  try {
    await callRpc("install_set_notify_recipients", { p_ids: ids });
    revalidatePath("/operations/settings");
    return { ok: true, message: "Saved." };
  } catch (error) {
    return { ok: false, message: error instanceof Error ? error.message : "Could not save install notifications." };
  }
}

export async function saveCategoryEffort(_state: ActionState, formData: FormData): Promise<ActionState> {
  await requireOperationsUser();
  try {
    const categories = formData.getAll("category").map(String);
    const crews = formData.getAll("buildCrew").map((value) => Number(value));
    const minutes = formData.getAll("buildMinutes").map((value) => Number(value));
    const notes = formData.getAll("note").map(String);
    const rows = categories.map((category, index) => ({
      category: category.trim(),
      build_crew: crews[index],
      build_minutes: minutes[index],
      note: notes[index]?.trim() || "Category build default",
    }));
    if (rows.some((row) => !row.category || !Number.isFinite(row.build_crew) || !Number.isFinite(row.build_minutes))) {
      return { ok: false, message: "Each category needs a crew and a build time." };
    }
    await callRpc("orbit_save_category_effort_defaults", {
      p_rows: rows,
      p_reason: requiredText(formData, "reason", "a short reason"),
    });
    revalidatePath("/operations/settings");
    return { ok: true, message: "Saved a new category effort version." };
  } catch (error) {
    return { ok: false, message: error instanceof Error ? error.message : "Could not save effort defaults." };
  }
}

export async function saveTerms(_state: ActionState, formData: FormData): Promise<ActionState> {
  await requireOperationsUser();
  try {
    const labels = formData.getAll("label").map((value) => String(value));
    const rates = formData.getAll("rate");
    const mileages = formData.getAll("mileage");
    if (labels.length === 0) throw new Error("The charges grid is empty.");
    const lines = labels.map((label, index) => ({
      label,
      rate: String(rates[index] ?? "").trim(),
      mileage: String(mileages[index] ?? "").trim(),
    }));
    await callRpc("orbit_save_terms", {
      p_lines: lines,
      p_change_reason: requiredText(formData, "reason", "a short reason"),
    });
    revalidatePath("/operations/settings");
    return { ok: true, message: "Saved a new charges version. It is not marked live." };
  } catch (error) {
    return { ok: false, message: error instanceof Error ? error.message : "Could not save the charges grid." };
  }
}

export async function createGateOverride(_state: ActionState, formData: FormData): Promise<ActionState> {
  await requireOperationsUser();
  try {
    await callRpc("orbit_insert_gate_override", {
      p_entity_schema: "ops",
      p_entity_table: "install_jobs",
      p_entity_id: requiredText(formData, "jobId", "a job", 80),
      p_gate: requiredText(formData, "gate", "a gate", 80),
      p_reason: requiredText(formData, "reason", "a reason", 2000),
    });
    revalidatePath("/operations/overrides");
    return { ok: true, message: "Override recorded." };
  } catch (error) {
    return { ok: false, message: error instanceof Error ? error.message : "Could not record that override." };
  }
}

export async function createPulseTask(_state: ActionState, formData: FormData): Promise<ActionState> {
  await requireOperationsUser();
  try {
    const kind = String(formData.get("kind") ?? "exception");
    const priority = String(formData.get("priority") ?? "normal");
    await callRpc("orbit_create_task", {
      p_kind: kind,
      p_title: requiredText(formData, "title", "a title", 200),
      p_body: String(formData.get("body") ?? "").trim() || null,
      p_priority: priority,
      p_due_at: null,
      p_assignee_id: null,
      p_entity_schema: null,
      p_entity_table: null,
      p_entity_id: null,
    });
    revalidatePath("/operations/tasks");
    return { ok: true, message: "Task added." };
  } catch (error) {
    return { ok: false, message: error instanceof Error ? error.message : "Could not add that task." };
  }
}

export async function markPulseNotificationRead(formData: FormData) {
  await requireOperationsUser();
  const id = String(formData.get("id") ?? "");
  if (!id) return;
  const supabase = await createClient();
  await supabase.rpc("orbit_mark_notifications_read", { p_ids: [id] });
  revalidatePath("/operations/notifications");
  revalidatePath("/operations");
  revalidatePath("/", "layout");
}

export async function markAllPulseNotificationsRead() {
  await requireOperationsUser();
  const supabase = await createClient();
  await supabase.rpc("orbit_mark_notifications_read", { p_ids: null });
  revalidatePath("/operations/notifications");
  revalidatePath("/operations");
  revalidatePath("/", "layout");
}

export async function setJobStatus(jobId: string, status: string): Promise<ActionState> {
  await requireOperationsUser();
  const context = await getOfficeContext();
  if (!canOverrideRequirements({ isOwner: context.is_owner })) {
    return { ok: false, message: "Only the owner can move a job." };
  }
  const supabase = await createClient();
  const { error } = await supabase.rpc("orbit_set_job_status", { p_job_id: jobId, p_status: status });
  if (error) return { ok: false, message: messageFromError(error, "Could not move that job.") };
  revalidatePath("/operations/jobs");
  revalidatePath(`/operations/jobs/${jobId}`);
  return { ok: true, message: "Status updated." };
}
