import { moduleAllows } from "@/lib/access";
import { getCurrentProfile } from "@/lib/auth";
import type { Profile } from "@/lib/types";

/** Logistics grant. View can open it. Edit is required for a change. */
export async function requireLogisticsApi(need: "view" | "edit" = "view"): Promise<{ profile: Profile | null; error: string | null; status: number }> {
  const profile = await getCurrentProfile();
  if (!profile) return { profile: null, error: "Sign in required.", status: 401 };
  if (!moduleAllows(profile, "logistics", need)) return { profile, error: "You do not have access to this feature.", status: 403 };
  return { profile, error: null, status: 200 };
}
