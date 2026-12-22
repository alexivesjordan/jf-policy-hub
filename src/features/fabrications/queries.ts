import "server-only";

import { isFixtureMode } from "@/lib/env";
import { createClient } from "@/lib/supabase/server";
import { asLabour, asMaterials, type FabJob, type FabQuote, type FabResource } from "./model";
import { fixtureBoard, fixtureConflicts, fixtureJob, fixtureQuote } from "./fixture-store";

function mapQuote(row: Record<string, unknown>): FabQuote {
  return {
    ...(row as unknown as FabQuote),
    labour: asLabour(row.labour),
    materials: asMaterials(row.materials),
    extras_not_allowed_for: Number(row.extras_not_allowed_for ?? 0),
  };
}

export async function loadFabBoard() {
  if (isFixtureMode()) return fixtureBoard();
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("fab_board");
  if (error) throw new Error(error.message);
  const row = (data ?? {}) as { quotes?: Record<string, unknown>[]; jobs?: FabJob[]; resources?: FabResource[] };
  return {
    quotes: (row.quotes ?? []).map(mapQuote),
    jobs: row.jobs ?? [],
    resources: row.resources ?? [],
  };
}

export async function loadFabQuote(id: string) {
  if (isFixtureMode()) return fixtureQuote(id);
  const board = await loadFabBoard();
  return board.quotes.find((quote) => quote.id === id) ?? null;
}

export async function loadFabJob(id: string) {
  if (isFixtureMode()) return fixtureJob(id);
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("fab_job_detail", { p_job: id });
  if (error) throw new Error(error.message);
  return data as { job: FabJob | null; events: unknown[]; notes: unknown[]; bookings: unknown[] };
}

export async function loadFabConflicts(resourceId: string, day: string) {
  if (isFixtureMode()) return fixtureConflicts(resourceId, day);
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("fab_conflicts", { p_resource: resourceId, p_day: day });
  if (error) throw new Error(error.message);
  return Array.isArray(data) ? data as { kind: string; label: string; href: string | null }[] : [];
}
