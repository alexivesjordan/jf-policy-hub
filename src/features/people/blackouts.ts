import "server-only";

import { isFixtureMode } from "@/lib/env";
import type { BlackoutWindow } from "@/lib/hr/blackouts";
import { sampleTeamGrid } from "@/lib/hr/team-grid";
import { createClient } from "@/lib/supabase/server";

function asBlackout(row: Record<string, unknown>): BlackoutWindow | null {
  const id = String(row.id ?? "");
  const scope = row.scope === "department" ? "department" : row.scope === "company" ? "company" : null;
  const startDate = String(row.start_date ?? row.startDate ?? "").slice(0, 10);
  const endDate = String(row.end_date ?? row.endDate ?? "").slice(0, 10);
  const label = String(row.label ?? "").trim();
  if (!id || !scope || !startDate || !endDate || !label) return null;
  const department = row.department ? String(row.department) : null;
  return { id, scope, department, startDate, endDate, label };
}

export async function loadBlackouts(): Promise<BlackoutWindow[]> {
  if (isFixtureMode()) return sampleTeamGrid().blackouts;
  const supabase = await createClient();
  const result = await supabase.from("hr_blackout_dates").select("id, scope, department, start_date, end_date, label").order("start_date");
  if (result.error || !Array.isArray(result.data)) return [];
  return result.data.flatMap((row) => {
    const item = asBlackout(row as Record<string, unknown>);
    return item ? [item] : [];
  });
}

export async function loadBlackoutAccess() {
  if (isFixtureMode()) return true;
  const supabase = await createClient();
  const result = await supabase.rpc("hr_can_manage_blackouts");
  return result.data === true;
}

export async function loadDepartments() {
  if (isFixtureMode()) return ["Installs", "Office", "Warehouse"];
  const supabase = await createClient();
  const result = await supabase.from("hr_employees").select("department").eq("status", "active");
  const names = new Set<string>();
  for (const row of result.data ?? []) {
    const department = String((row as { department?: string | null }).department ?? "").trim();
    if (department) names.add(department);
  }
  return [...names].sort((left, right) => left.localeCompare(right));
}
