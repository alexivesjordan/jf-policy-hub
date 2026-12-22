import "server-only";

import { cache } from "react";
import { redirect } from "next/navigation";
import { headers } from "next/headers";
import { accessRedirect, canUseFabrications, canUseOperations, canUsePeople, canUseSales, canUseService, moduleAllows, workspaceDenialRedirect } from "@/lib/access";
import { isWorkspaceDenial } from "@/lib/errors";
import { createClient } from "@/lib/supabase/server";
import type { ModuleAccess, Profile, Role } from "@/lib/types";

const profileColumns =
  "id, email, first_name, last_name, full_name, role, is_active, access_granted, can_review, last_sign_in_at, created_at, updated_at";

export const getCurrentProfile = cache(async (): Promise<Profile | null> => {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return null;

  const [{ data, error }, modules] = await Promise.all([
    supabase.from("profiles").select(profileColumns).eq("id", user.id).maybeSingle(),
    supabase.from("module_access").select("module_id, enabled").eq("profile_id", user.id),
  ]);

  if (error || !data) {
    if (error) console.error(error);
    return null;
  }

  const profile = data as Profile;
  if (modules.error) {
    console.error(modules.error);
    return profile;
  }

  profile.modules = (modules.data ?? []) as ModuleAccess[];
  const access = await supabase.rpc("workspace_my_access");
  if (!access.error && access.data && typeof access.data === "object") {
    const row = access.data as Record<string, string>;
    profile.workspace_role = row.role as Profile["workspace_role"];
    profile.access_mode = row.mode as Profile["access_mode"];
    profile.levels = {
      people: row.people as "none" | "view" | "edit",
      service: row.service as "none" | "view" | "edit",
      supply: row.supply as "none" | "view" | "edit",
      operations: row.operations as "none" | "view" | "edit",
      sales: row.sales as "none" | "view" | "edit",
      finance: row.finance as "none" | "view" | "edit",
      logistics: row.logistics as "none" | "view" | "edit",
      fabrications: row.fabrications as "none" | "view" | "edit",
    };
  }
  return profile;
});

export async function requireUser() {
  const profile = await getCurrentProfile();
  const destination = accessRedirect(profile);
  if (destination) redirect(destination);
  return profile as Profile;
}

export async function requireOperationsUser() {
  const profile = await getCurrentProfile();
  if (!profile) redirect("/login");
  if (!profile.access_granted) redirect("/no-access");
  if (!profile.is_active) redirect("/account-inactive");
  if (!canUseOperations(profile)) {
    redirect(canUseService(profile) ? "/service" : canUsePeople(profile) ? "/people" : "/no-access");
  }
  return profile;
}

export async function requireServiceUser() {
  const profile = await getCurrentProfile();
  if (!profile) redirect("/login");
  if (!profile.access_granted) redirect("/no-access");
  if (!profile.is_active) redirect("/account-inactive");
  if (!canUseService(profile)) {
    redirect(canUseOperations(profile) ? "/operations" : canUsePeople(profile) ? "/people" : "/no-access");
  }
  return profile;
}

export async function requireWorkspaceAdmin() {
  const profile = await getCurrentProfile();
  const destination = workspaceDenialRedirect(profile);
  if (destination) redirect(destination);
  return profile as Profile;
}

/** A workspace RPC refusal should land on the no-access page, not an error or an empty screen. */
export function denyWorkspace(error: { message?: string; details?: string } | null | undefined) {
  if (isWorkspaceDenial(error)) redirect("/no-access?reason=workspace");
}

/** Owners and admins. A sales rep passes workspace_can('sales','edit'), so that does not gate these fields. */
export async function canEditQuoteSettings() {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("workspace_is_admin");
  return !error && data === true;
}

export async function requireFabricationsUser() {
  const profile = await getCurrentProfile();
  if (!profile) redirect("/login");
  if (!profile.access_granted) redirect("/no-access");
  if (!profile.is_active) redirect("/account-inactive");
  if (!canUseFabrications(profile)) {
    redirect(canUsePeople(profile) ? "/people" : canUseOperations(profile) ? "/operations" : canUseService(profile) ? "/service" : "/no-access");
  }
  return profile;
}

export async function requireSalesUser() {
  const profile = await getCurrentProfile();
  if (!profile) redirect("/login");
  if (!profile.access_granted) redirect("/no-access");
  if (!profile.is_active) redirect("/account-inactive");
  if (!canUseSales(profile)) {
    redirect(canUsePeople(profile) ? "/people" : canUseOperations(profile) ? "/operations" : canUseService(profile) ? "/service" : "/no-access");
  }
  return profile;
}

export async function requirePeopleEditor() {
  const profile = await getCurrentProfile();
  if (!profile) redirect("/login");
  if (!profile.access_granted) redirect("/no-access");
  if (!profile.is_active) redirect("/account-inactive");
  if (!moduleAllows(profile, "people", "edit")) {
    redirect(canUsePeople(profile) ? "/people" : "/no-access");
  }
  return profile;
}

export async function requireRole(roles: Role[]) {
  const profile = await requireUser();
  if (!roles.includes(profile.role)) redirect("/people");
  return profile;
}

export async function requestOrigin() {
  const headerList = await headers();
  const host = headerList.get("x-forwarded-host") ?? headerList.get("host");
  const proto = headerList.get("x-forwarded-proto") ?? "http";
  if (!host) return "http://localhost:3000";
  return `${proto}://${host}`;
}
