"use server";

import { revalidatePath } from "next/cache";
import type { ActionState } from "@/lib/action-state";
import { messageFromError } from "@/lib/errors";
import { isFixtureMode } from "@/lib/env";
import { createClient } from "@/lib/supabase/server";

const DAY = /^\d{4}-\d{2}-\d{2}$/;
const ID = /^[0-9a-f-]{36}$/i;

function done(message: string): ActionState {
  revalidatePath("/people/settings");
  revalidatePath("/people/calendar");
  revalidatePath("/people/time-off");
  return { ok: true, message };
}

async function allowed() {
  if (isFixtureMode()) return true;
  const supabase = await createClient();
  const result = await supabase.rpc("hr_can_manage_blackouts");
  return result.data === true;
}

export async function saveBlackout(_state: ActionState, formData: FormData): Promise<ActionState> {
  if (!(await allowed())) return { ok: false, message: "You cannot change blackout dates." };
  const scope = String(formData.get("scope") ?? "");
  const department = String(formData.get("department") ?? "").trim();
  const start = String(formData.get("start") ?? "");
  const end = String(formData.get("end") ?? "");
  const label = String(formData.get("label") ?? "").trim();
  if (scope !== "company" && scope !== "department") return { ok: false, message: "Choose a scope." };
  if (scope === "department" && !department) return { ok: false, message: "Choose a department." };
  if (!DAY.test(start) || !DAY.test(end) || end < start) return { ok: false, message: "Check the dates." };
  if (label.length < 1 || label.length > 80) return { ok: false, message: "Use a short label." };
  if (isFixtureMode()) return done("Blackout saved.");
  const supabase = await createClient();
  const id = String(formData.get("id") ?? "");
  const row = {
    scope,
    department: scope === "department" ? department : null,
    start_date: start,
    end_date: end,
    label,
  };
  const result = ID.test(id)
    ? await supabase.from("hr_blackout_dates").update(row).eq("id", id)
    : await supabase.from("hr_blackout_dates").insert(row);
  if (result.error) return { ok: false, message: messageFromError(result.error, "Could not save that blackout.") };
  return done("Blackout saved.");
}

export async function deleteBlackout(_state: ActionState, formData: FormData): Promise<ActionState> {
  if (!(await allowed())) return { ok: false, message: "You cannot change blackout dates." };
  const id = String(formData.get("id") ?? "");
  if (!ID.test(id)) return { ok: false, message: "That blackout is not here." };
  if (isFixtureMode()) return done("Blackout removed.");
  const supabase = await createClient();
  const result = await supabase.from("hr_blackout_dates").delete().eq("id", id);
  if (result.error) return { ok: false, message: messageFromError(result.error, "Could not remove that blackout.") };
  return done("Blackout removed.");
}
