export const TEST_SUPABASE_REF = "jqdhkrlopmgbwbjebgxy";
export const PROD_SUPABASE_REF = "betcmpiriodyqvwgnoip";

/** Backfill may talk only to the TEST project. Production is refused before any query. */
export function assertTestSupabaseUrl(url: string) {
  const value = url.trim();
  if (!value) throw new Error("Supabase URL is not set.");
  if (value.includes(PROD_SUPABASE_REF)) throw new Error("Refusing production Supabase.");
  if (!value.includes(TEST_SUPABASE_REF)) throw new Error("Radar screening backfill runs on the TEST project only.");
  return value;
}
