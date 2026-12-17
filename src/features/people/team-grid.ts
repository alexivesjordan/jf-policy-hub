import "server-only";

import { isFixtureMode } from "@/lib/env";
import type { BlackoutWindow } from "@/lib/hr/blackouts";
import { monthStart, daysInMonth, sampleTeamGrid, type BankHolidayMark, type SpanLayer, type TeamGrid, type TeamPerson, type TeamSpan } from "@/lib/hr/team-grid";
import { createClient } from "@/lib/supabase/server";

const SPAN_LAYERS = new Set<SpanLayer>(["holiday", "leave_request", "other_leave", "sickness_open", "sickness_closed"]);

function day(value: unknown) {
  const text = String(value ?? "").slice(0, 10);
  return /^\d{4}-\d{2}-\d{2}$/.test(text) ? text : "";
}

function people(value: unknown): TeamPerson[] {
  if (!Array.isArray(value)) return [];
  return value.flatMap((item) => {
    if (!item || typeof item !== "object") return [];
    const row = item as Record<string, unknown>;
    const id = String(row.id ?? "");
    const name = String(row.name ?? "").trim();
    if (!id || !name) return [];
    return [{
      id,
      name,
      department: String(row.department ?? ""),
      team: String(row.team ?? ""),
      location: String(row.location ?? ""),
      approvee: row.approvee === true,
    }];
  });
}

function spans(value: unknown): TeamSpan[] {
  if (!Array.isArray(value)) return [];
  return value.flatMap((item) => {
    if (!item || typeof item !== "object") return [];
    const row = item as Record<string, unknown>;
    const layer = String(row.layer ?? "") as SpanLayer;
    const id = String(row.id ?? "");
    const employeeId = String(row.employeeId ?? "");
    const startsOn = day(row.startsOn);
    const endsOn = day(row.endsOn);
    if (!SPAN_LAYERS.has(layer) || !id || !employeeId || !startsOn || !endsOn) return [];
    if ("reason" in row || "reason_category" in row) return [];
    const href = typeof row.href === "string" && row.href.startsWith("/people/") ? row.href : null;
    return [{
      id,
      employeeId,
      layer,
      startsOn,
      endsOn,
      startHalf: row.startHalf === true,
      endHalf: row.endHalf === true,
      href,
    }];
  });
}

function holidays(value: unknown): BankHolidayMark[] {
  if (!Array.isArray(value)) return [];
  return value.flatMap((item) => {
    if (!item || typeof item !== "object") return [];
    const row = item as Record<string, unknown>;
    const date = day(row.date);
    const title = String(row.title ?? "").trim();
    if (!date || !title) return [];
    return [{ date, title, kind: row.kind === "company" ? "company" as const : "statutory" as const }];
  });
}

function blackouts(value: unknown): BlackoutWindow[] {
  if (!Array.isArray(value)) return [];
  return value.flatMap((item) => {
    if (!item || typeof item !== "object") return [];
    const row = item as Record<string, unknown>;
    const id = String(row.id ?? "");
    const startDate = day(row.startDate);
    const endDate = day(row.endDate);
    const label = String(row.label ?? "").trim();
    const scope = row.scope === "department" ? "department" : row.scope === "company" ? "company" : null;
    if (!id || !scope || !startDate || !endDate || !label) return [];
    return [{ id, scope, department: row.department ? String(row.department) : null, startDate, endDate, label }];
  });
}

export async function loadTeamGrid(anchor: string): Promise<{ grid: TeamGrid; error: string | null }> {
  const from = monthStart(anchor);
  const days = daysInMonth(from);
  const to = days[days.length - 1] ?? from;
  if (isFixtureMode()) return { grid: sampleTeamGrid(), error: null };
  const supabase = await createClient();
  const result = await supabase.rpc("hr_team_grid", { p_from: from, p_to: to });
  if (result.error || !result.data || typeof result.data !== "object") {
    return { grid: { people: [], spans: [], bankHolidays: [], blackouts: [] }, error: "Team calendar is not available yet." };
  }
  const payload = result.data as Record<string, unknown>;
  return {
    grid: {
      people: people(payload.people),
      spans: spans(payload.spans),
      bankHolidays: holidays(payload.bankHolidays),
      blackouts: blackouts(payload.blackouts),
    },
    error: null,
  };
}
