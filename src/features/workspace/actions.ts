"use server";

import { revalidatePath } from "next/cache";
import { denyWorkspace, requireWorkspaceAdmin } from "@/lib/auth";
import { authConfirmRedirect } from "@/lib/site-url";
import { passwordSetupPath } from "@/lib/auth-link";
import { hasServiceRole } from "@/lib/env";
import { messageFromError } from "@/lib/errors";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import { MEMBER_ACTIVITY_PAGE, pageOfActivity, parseMemberActivity, type MemberActivityEvent } from "@/lib/member-activity";
import { INVITE_ALREADY_SIGNED_IN, INVITE_NEEDS_EMAIL, INVITE_NOT_SENT, resendInviteEmail, type ResendState } from "@/lib/workspace-invite";
import { personName } from "@/lib/names";
import { GRANT_MODULE_IDS, grantsFromLevels, parseTeamMemberType } from "@/lib/pulse-grants";
import { roleNeedsManager } from "@/lib/workspace-roles";

function clean(value: FormDataEntryValue | null) {
  return typeof value === "string" ? value.trim() : "";
}

export type WorkspaceFormState = { message: string } | null;

function nameProblem(formData: FormData) {
  const first = clean(formData.get("firstName"));
  const last = clean(formData.get("lastName"));
  if (!first && !last) return "Enter a first and last name.";
  if (!first) return "Enter a first name.";
  if (!last) return "Enter a last name.";
  if (first.length > 80 || last.length > 80) return "Enter a shorter name.";
  return null;
}

function grantPayload(formData: FormData) {
  const levels: Record<string, string> = {};
  for (const moduleId of GRANT_MODULE_IDS) {
    levels[moduleId] = clean(formData.get(`level-${moduleId}`)) || "none";
  }
  return grantsFromLevels(levels);
}

function memberTypeProblem(formData: FormData) {
  return parseTeamMemberType(clean(formData.get("teamMemberType"))) ? null : "Choose a team member type.";
}

export async function saveWorkspaceTeam(formData: FormData) {
  await requireWorkspaceAdmin();
  const supabase = await createClient();
  const id = clean(formData.get("teamId"));
  const { error } = await supabase.rpc("workspace_save_team", {
    p_id: id || null,
    p_name: clean(formData.get("name")),
  });
  if (error) {
    denyWorkspace(error);
    throw new Error(messageFromError(error, "Could not save that team."));
  }
  revalidatePath("/settings/workspace/teams");
}

export async function deleteWorkspaceTeam(formData: FormData) {
  await requireWorkspaceAdmin();
  const supabase = await createClient();
  const { error } = await supabase.rpc("workspace_delete_team", { p_id: clean(formData.get("teamId")) });
  if (error) {
    denyWorkspace(error);
    throw new Error(messageFromError(error, "Could not delete that team."));
  }
  revalidatePath("/settings/workspace/teams");
}

export async function saveWorkspaceUser(_prev: WorkspaceFormState, formData: FormData): Promise<WorkspaceFormState> {
  const profile = await requireWorkspaceAdmin();
  const problem = nameProblem(formData) ?? memberTypeProblem(formData);
  if (problem) return { message: problem };
  const names = personName(clean(formData.get("firstName")), clean(formData.get("lastName")));
  if (!names) return { message: "Enter a first and last name." };
  const supabase = await createClient();
  const userId = clean(formData.get("userId"));
  const role = clean(formData.get("workspaceRole"));
  if (profile.workspace_role === "owner" && role) {
    const manager = roleNeedsManager(role) ? clean(formData.get("managerId")) : "";
    const roleSave = await supabase.rpc("workspace_set_role", {
      p_profile: userId,
      p_role: role,
      p_manager: manager || null,
    });
    if (roleSave.error) {
      denyWorkspace(roleSave.error);
      return { message: messageFromError(roleSave.error, "Could not save that role.") };
    }
  }
  const { error } = await supabase.rpc("workspace_save_user", {
    p_profile: userId,
    p_active: formData.get("isActive") === "yes",
    p_grants: grantPayload(formData),
    p_team_member_type: clean(formData.get("teamMemberType")),
  });
  if (error) {
    denyWorkspace(error);
    return { message: messageFromError(error, "Could not save that user.") };
  }
  const named = await supabase.rpc("save_person_name", {
    p_profile: userId,
    p_first_name: names.firstName,
    p_last_name: names.lastName,
  });
  if (named.error) {
    return { message: messageFromError(named.error, "Could not save that name.") };
  }
  revalidatePath("/settings/workspace/users");
  revalidatePath("/settings/workspace/members");
  revalidatePath(`/settings/workspace/members/${userId}`);
  return null;
}

export async function inviteWorkspaceUser(_prev: WorkspaceFormState, formData: FormData): Promise<WorkspaceFormState> {
  await requireWorkspaceAdmin();
  const problem = nameProblem(formData) ?? memberTypeProblem(formData);
  if (problem) return { message: problem };
  const email = clean(formData.get("email"));
  const names = personName(clean(formData.get("firstName")), clean(formData.get("lastName")));
  if (!names) return { message: "Enter a first and last name." };
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("workspace_prepare_invite", {
    p_email: email,
    p_first_name: names.firstName,
    p_last_name: names.lastName,
    p_grants: grantPayload(formData),
    p_team_member_type: clean(formData.get("teamMemberType")),
  });
  if (error) {
    denyWorkspace(error);
    return { message: messageFromError(error, "We could not save that invite.") };
  }
  const prepared = (data ?? {}) as { already_registered?: boolean; user_id?: string | null };
  if (!prepared.already_registered) {
    if (!hasServiceRole()) return { message: "Their access is saved, but sending the invite email needs SUPABASE_SERVICE_ROLE_KEY on the server." };
    const service = createAdminClient();
    if (!service) return { message: "Their access is saved, but sending the invite email needs SUPABASE_SERVICE_ROLE_KEY on the server." };
    const { error: inviteError } = await service.auth.admin.inviteUserByEmail(email, {
      data: { first_name: names.firstName, last_name: names.lastName, full_name: `${names.firstName} ${names.lastName}` },
      redirectTo: authConfirmRedirect(passwordSetupPath()),
    });
    if (inviteError && !inviteError.message.toLowerCase().includes("already")) {
      return { message: "Their access is saved, but the invite email was not sent. Try again in a moment." };
    }
  }
  revalidatePath("/settings/workspace/users");
  revalidatePath("/settings/workspace/members");
  return null;
}

export async function setRecordOwner(_prev: WorkspaceFormState, formData: FormData): Promise<WorkspaceFormState> {
  await requireWorkspaceAdmin();
  const supabase = await createClient();
  const owner = clean(formData.get("ownerId"));
  const { error } = await supabase.rpc("set_record_owner", {
    p_kind: clean(formData.get("kind")),
    p_id: clean(formData.get("recordId")),
    p_owner: owner || null,
  });
  if (error) {
    denyWorkspace(error);
    return { message: messageFromError(error, "Could not save the owner.") };
  }
  const recordId = clean(formData.get("recordId"));
  revalidatePath("/operations/jobs");
  revalidatePath(`/operations/jobs/${recordId}`);
  revalidatePath("/operations/installs");
  revalidatePath(`/operations/installs/${recordId}`);
  revalidatePath("/sales/installs");
  revalidatePath(`/sales/installs/${recordId}`);
  return null;
}

export async function deleteWorkspaceUser(_prev: WorkspaceFormState, formData: FormData): Promise<WorkspaceFormState> {
  await requireWorkspaceAdmin();
  const userId = clean(formData.get("userId"));
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("admin_delete_user", { p_profile: userId });
  if (error) {
    denyWorkspace(error);
    return { message: messageFromError(error, "Could not delete that user.") };
  }
  const mode = (data as { mode?: string } | null)?.mode;
  if (!hasServiceRole()) {
    return { message: mode === "hard"
      ? "The account is ready to remove, but signing them out needs SUPABASE_SERVICE_ROLE_KEY on the server."
      : "They are removed from Pulse, but blocking sign-in needs SUPABASE_SERVICE_ROLE_KEY on the server." };
  }
  const service = createAdminClient();
  if (!service) {
    return { message: "They are removed from Pulse, but blocking sign-in needs SUPABASE_SERVICE_ROLE_KEY on the server." };
  }
  if (mode === "hard") {
    const removed = await service.auth.admin.deleteUser(userId);
    if (removed.error) return { message: "Could not remove that sign-in. Try again in a moment." };
  } else {
    const banned = await service.auth.admin.updateUserById(userId, { ban_duration: "876000h" });
    if (banned.error) return { message: "They are removed from Pulse, but the sign-in ban did not save. Try again in a moment." };
  }
  revalidatePath("/settings/workspace/users");
  return { message: mode === "hard" ? "User deleted." : "User deleted. Their name stays on past records." };
}

export async function resendWorkspaceInvite(_prev: ResendState, formData: FormData): Promise<ResendState> {
  await requireWorkspaceAdmin();
  const email = clean(formData.get("email"));
  if (!email) return { ok: false, message: INVITE_NEEDS_EMAIL, nonce: crypto.randomUUID() };
  const supabase = await createClient();
  const existing = await supabase.from("profiles").select("last_sign_in_at").eq("email", email).maybeSingle();
  if (existing.error) {
    denyWorkspace(existing.error);
    return { ok: false, message: INVITE_NOT_SENT, nonce: crypto.randomUUID() };
  }
  if (existing.data?.last_sign_in_at) {
    return { ok: false, message: INVITE_ALREADY_SIGNED_IN, nonce: crypto.randomUUID() };
  }
  const redirectTo = authConfirmRedirect(passwordSetupPath());
  const service = hasServiceRole() ? createAdminClient() : null;
  const result = await resendInviteEmail({
    email,
    redirectTo,
    hasServiceRole: hasServiceRole(),
    send: service ? (address, options) => service.auth.admin.inviteUserByEmail(address, options) : null,
  });
  if (result?.ok) {
    const logged = await supabase.rpc("workspace_log_invite_resent", { p_email: email });
    if (logged.error) denyWorkspace(logged.error);
    revalidatePath("/settings/workspace/members");
    revalidatePath("/settings/workspace/members/[id]", "page");
  }
  return result;
}

export async function loadEarlierMemberActivity(id: string, before: string): Promise<{ events: MemberActivityEvent[]; hasMore: boolean }> {
  await requireWorkspaceAdmin();
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("workspace_member_activity", {
    p_id: id,
    p_limit: MEMBER_ACTIVITY_PAGE + 1,
    p_before: before,
  });
  if (error) {
    denyWorkspace(error);
    throw new Error(messageFromError(error, "Could not load earlier activity."));
  }
  return pageOfActivity(parseMemberActivity(data));
}

export async function revokeWorkspaceInvite(formData: FormData) {
  await requireWorkspaceAdmin();
  const supabase = await createClient();
  const { error } = await supabase.rpc("workspace_revoke_invite", { p_email: clean(formData.get("email")) });
  if (error) {
    denyWorkspace(error);
    throw new Error(messageFromError(error, "Could not revoke that invite."));
  }
  revalidatePath("/settings/workspace/members");
}
