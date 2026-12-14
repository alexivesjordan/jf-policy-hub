/**
 * Screen existing Opportunity Radar rows that are still not screened.
 *
 * Dry-run unless --apply is passed. Refuses every database except TEST
 * (jqdhkrlopmgbwbjebgxy). Do not point this at production.
 *
 *   NEXT_PUBLIC_SUPABASE_URL=... SUPABASE_SERVICE_ROLE_KEY=... npm run screen:radar
 *   NEXT_PUBLIC_SUPABASE_URL=... SUPABASE_SERVICE_ROLE_KEY=... OPENAI_API_KEY=... npm run screen:radar -- --apply --limit 40
 */
import { createClient } from "@supabase/supabase-js";
import { screenConfig, screenNotices } from "../src/features/radar/screen";
import { assertTestSupabaseUrl } from "../src/features/radar/screen-target";

const apply = process.argv.includes("--apply");
const limitAt = process.argv.indexOf("--limit");
const requested = limitAt >= 0 ? Number(process.argv[limitAt + 1]) : 40;
const limit = Number.isFinite(requested) ? Math.max(1, Math.min(200, Math.floor(requested))) : 40;

const url = process.env.NEXT_PUBLIC_SUPABASE_URL ?? "";
const key = process.env.SUPABASE_SERVICE_ROLE_KEY ?? "";

try {
  assertTestSupabaseUrl(url);
} catch (error) {
  console.error(error instanceof Error ? error.message : "Refusing this Supabase project.");
  process.exit(1);
}

if (!key) {
  console.error("Set SUPABASE_SERVICE_ROLE_KEY.");
  process.exit(1);
}

const admin = createClient(url, key, { auth: { autoRefreshToken: false, persistSession: false } });

const counted = await admin
  .from("radar_opportunities")
  .select("id", { count: "exact", head: true })
  .eq("screen_status", "not_screened");

if (counted.error) {
  console.error("Could not count notices.");
  process.exit(1);
}

const pending = counted.count ?? 0;
console.log(`Not screened: ${pending}`);

if (!apply) {
  const sample = await admin
    .from("radar_opportunities")
    .select("title, buyer")
    .eq("screen_status", "not_screened")
    .order("discovered_at", { ascending: false })
    .limit(10);
  for (const row of sample.data ?? []) {
    const record = row as { title?: string; buyer?: string };
    console.log(`- ${record.buyer || "Unknown"}: ${record.title || "Notice"}`);
  }
  console.log("Dry run. Pass --apply to screen.");
  process.exit(0);
}

const config = screenConfig();
if (!config.key) {
  console.error("Set OPENAI_API_KEY before --apply.");
  process.exit(1);
}

const loaded = await admin
  .from("radar_opportunities")
  .select("id, title, buyer, description, scope_summary, cpv_codes, value_amount")
  .eq("screen_status", "not_screened")
  .order("discovered_at", { ascending: false })
  .limit(limit);

if (loaded.error || !Array.isArray(loaded.data)) {
  console.error("Could not read notices.");
  process.exit(1);
}

const notices = loaded.data.flatMap((row) => {
  const record = row as {
    id?: string;
    title?: string | null;
    buyer?: string | null;
    description?: string | null;
    scope_summary?: string | null;
    cpv_codes?: string[] | null;
    value_amount?: number | null;
  };
  if (!record.id) return [];
  return [{
    id: record.id,
    title: record.title ?? "",
    buyer: record.buyer ?? "",
    description: `${record.description ?? ""}\n${record.scope_summary ?? ""}`.trim(),
    cpvCodes: Array.isArray(record.cpv_codes) ? record.cpv_codes : [],
    valueAmount: record.value_amount == null ? null : Number(record.value_amount),
  }];
});

const batch = await screenNotices(notices, { config: { ...config, cap: limit } });
let saved = 0;
for (const [id, fields] of batch.fields) {
  const updated = await admin
    .from("radar_opportunities")
    .update(fields)
    .eq("id", id)
    .eq("screen_status", "not_screened");
  if (!updated.error) saved += 1;
}

console.log(`Screened ${batch.screened}. Rejected ${batch.rejected}. Saved ${saved}.`);
if (batch.warning) console.warn(batch.warning);
process.exit(batch.warning && saved === 0 ? 1 : 0);
