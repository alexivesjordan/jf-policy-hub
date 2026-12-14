"use server";

import { revalidatePath } from "next/cache";
import { canEditRadar, requireRadarUser } from "@/features/radar/access";
import { parseRejectReason, parseSalesPatch, parseTaskTitle } from "@/features/radar/detail-form";
import type { RadarActionState } from "@/features/radar/actions";
import { messageFromError } from "@/lib/errors";
import { createClient } from "@/lib/supabase/server";

const UUID = /^[0-9a-f-]{36}$/i;
const DAY = /^\d{4}-\d{2}-\d{2}$/;

function fail(message: string): RadarActionState {
  return { ok: false, message };
}

async function editor() {
  const profile = await requireRadarUser();
  if (!canEditRadar(profile)) return { profile, denied: "You can view the radar. Editing needs sales edit." as const };
  return { profile, denied: null };
}

function refresh(id: string) {
  revalidatePath("/sales/radar");
  revalidatePath(`/sales/radar/${id}`);
}

export async function saveOpportunitySales(_state: RadarActionState, formData: FormData): Promise<RadarActionState> {
  const gate = await editor();
  if (gate.denied) return fail(gate.denied);
  const id = String(formData.get("id") ?? "");
  if (!UUID.test(id)) return fail("That opportunity is not available.");
  const parsed = parseSalesPatch({
    outreach: String(formData.get("outreach_status") ?? ""),
    followUp: String(formData.get("next_follow_up") ?? ""),
    notes: String(formData.get("sales_notes") ?? ""),
    ownerId: String(formData.get("owner_id") ?? ""),
  });
  if (!parsed.ok) return fail(parsed.message);
  const supabase = await createClient();
  const saved = await supabase.from("radar_opportunities").update(parsed.patch).eq("id", id);
  if (saved.error) return fail(messageFromError(saved.error, "Could not save."));
  refresh(id);
  return { ok: true, message: "Saved." };
}

export async function archiveOpportunity(id: string, restore: boolean): Promise<RadarActionState> {
  const gate = await editor();
  if (gate.denied) return fail(gate.denied);
  if (!UUID.test(id)) return fail("That opportunity is not available.");
  const supabase = await createClient();
  const loaded = await supabase.from("radar_opportunities").select("id, status").eq("id", id).maybeSingle();
  if (loaded.error || !loaded.data) return fail("That opportunity is not available.");
  if ((loaded.data as { status?: string }).status === "pushed_to_hubspot") return fail("A converted opportunity stays on the list.");
  const saved = await supabase
    .from("radar_opportunities")
    .update(restore ? { archived_at: null, archived_by: null } : { archived_at: new Date().toISOString(), archived_by: gate.profile.id })
    .eq("id", id);
  if (saved.error) return fail(messageFromError(saved.error, "Could not update the opportunity."));
  refresh(id);
  return { ok: true, message: restore ? "Restored." : "Archived." };
}

export async function setScreenOverride(id: string, choice: "restored" | "rejected"): Promise<RadarActionState> {
  const gate = await editor();
  if (gate.denied) return fail(gate.denied);
  if (!UUID.test(id)) return fail("That opportunity is not available.");
  if (choice !== "restored" && choice !== "rejected") return fail("That screening choice is not available.");
  const supabase = await createClient();
  const saved = await supabase
    .from("radar_opportunities")
    .update({
      screen_override: choice,
      screen_override_at: new Date().toISOString(),
      screen_override_by: gate.profile.id,
    })
    .eq("id", id);
  if (saved.error) return fail(messageFromError(saved.error, "Could not update the screening."));
  refresh(id);
  return { ok: true, message: choice === "restored" ? "Restored." : "Rejected." };
}

export async function rejectOpportunity(id: string, reason: string): Promise<RadarActionState> {
  const gate = await editor();
  if (gate.denied) return fail(gate.denied);
  if (!UUID.test(id)) return fail("That opportunity is not available.");
  const parsed = parseRejectReason(reason);
  if (!parsed.ok) return fail(parsed.message);
  const supabase = await createClient();
  const loaded = await supabase.from("radar_opportunities").select("status").eq("id", id).maybeSingle();
  if (loaded.error || !loaded.data) return fail("That opportunity is not available.");
  if ((loaded.data as { status?: string }).status === "pushed_to_hubspot") return fail("A converted opportunity stays converted.");
  const saved = await supabase.from("radar_opportunities").update({ status: "dismissed", dismiss_reason: parsed.reason }).eq("id", id);
  if (saved.error) return fail(messageFromError(saved.error, "Could not reject the opportunity."));
  refresh(id);
  return { ok: true, message: "Rejected." };
}

export async function addOpportunityTask(id: string, title: string, dueOn: string): Promise<RadarActionState> {
  const gate = await editor();
  if (gate.denied) return fail(gate.denied);
  if (!UUID.test(id)) return fail("That opportunity is not available.");
  const parsed = parseTaskTitle(title);
  if (!parsed.ok) return fail(parsed.message);
  const due = dueOn.trim();
  if (due && !DAY.test(due)) return fail("Choose a due date.");
  const supabase = await createClient();
  const saved = await supabase.from("radar_tasks").insert({
    opportunity_id: id,
    title: parsed.title,
    due_on: due || null,
    created_by: gate.profile.id,
    assignee_id: gate.profile.id,
  });
  if (saved.error) return fail(messageFromError(saved.error, "Could not add the task."));
  refresh(id);
  return { ok: true, message: "Added." };
}

export async function completeOpportunityTask(opportunityId: string, taskId: string, done: boolean): Promise<RadarActionState> {
  const gate = await editor();
  if (gate.denied) return fail(gate.denied);
  if (!UUID.test(opportunityId) || !UUID.test(taskId)) return fail("That task is not available.");
  const supabase = await createClient();
  const saved = await supabase
    .from("radar_tasks")
    .update({ completed_at: done ? new Date().toISOString() : null })
    .eq("id", taskId)
    .eq("opportunity_id", opportunityId);
  if (saved.error) return fail(messageFromError(saved.error, "Could not update the task."));
  refresh(opportunityId);
  return { ok: true, message: done ? "Done." : "Reopened." };
}

export async function addOpportunityTeammate(opportunityId: string, profileId: string): Promise<RadarActionState> {
  const gate = await editor();
  if (gate.denied) return fail(gate.denied);
  if (!UUID.test(opportunityId) || !UUID.test(profileId)) return fail("Choose a colleague.");
  const supabase = await createClient();
  const saved = await supabase.from("radar_team_members").insert({
    opportunity_id: opportunityId,
    profile_id: profileId,
    added_by: gate.profile.id,
  });
  if (saved.error) return fail(messageFromError(saved.error, "Could not add that colleague."));
  refresh(opportunityId);
  return { ok: true, message: "Added." };
}

export async function removeOpportunityTeammate(opportunityId: string, profileId: string): Promise<RadarActionState> {
  const gate = await editor();
  if (gate.denied) return fail(gate.denied);
  if (!UUID.test(opportunityId) || !UUID.test(profileId)) return fail("That colleague is not on the team.");
  const supabase = await createClient();
  const saved = await supabase.from("radar_team_members").delete().eq("opportunity_id", opportunityId).eq("profile_id", profileId);
  if (saved.error) return fail(messageFromError(saved.error, "Could not remove that colleague."));
  refresh(opportunityId);
  return { ok: true, message: "Removed." };
}
