import "server-only";

import { ACCESS_PRICE_PLACEHOLDERS } from "@/lib/installs/access-price";
import { createAdminClient } from "@/lib/supabase/admin";

/** Metres. Falls back to the placeholder when pricing settings cannot be read. */
export async function readLongCarryThresholdM() {
  const admin = createAdminClient();
  if (!admin) return ACCESS_PRICE_PLACEHOLDERS.longCarryThresholdM;
  const { data, error } = await admin.rpc("orbit_pricing_snapshot");
  if (error || !data || typeof data !== "object") return ACCESS_PRICE_PLACEHOLDERS.longCarryThresholdM;
  const value = Number((data as { access_long_carry_threshold_m?: unknown }).access_long_carry_threshold_m);
  return Number.isFinite(value) && value > 0 ? value : ACCESS_PRICE_PLACEHOLDERS.longCarryThresholdM;
}
