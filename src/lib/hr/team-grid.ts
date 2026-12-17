import { addDays } from "@/lib/hr/leave";
import type { BlackoutWindow } from "@/lib/hr/blackouts";

export const TEAM_LAYERS = ["holiday", "leave_request", "other_leave", "sickness", "bank_holiday", "blackout"] as const;
export type TeamLayer = (typeof TEAM_LAYERS)[number];

export type SpanLayer = "holiday" | "leave_request" | "other_leave" | "sickness_open" | "sickness_closed";

export type TeamPerson = {
  id: string;
  name: string;
  department: string;
  team: string;
  location: string;
  approvee: boolean;
};

export type TeamSpan = {
  id: string;
  employeeId: string;
  layer: SpanLayer;
  startsOn: string;
  endsOn: string;
  startHalf: boolean;
  endHalf: boolean;
  href: string | null;
};

export type BankHolidayMark = {
  date: string;
  title: string;
  kind: "statutory" | "company";
};

export type TeamGrid = {
  people: TeamPerson[];
  spans: TeamSpan[];
  bankHolidays: BankHolidayMark[];
  blackouts: BlackoutWindow[];
};

export type TeamFilters = {
  q: string;
  department: string;
  team: string;
  location: string;
  approvees: boolean;
};

export const LOCATIONS = [
  ["office", "Office"],
  ["warehouse", "Warehouse"],
  ["field", "Field"],
] as const;

export function locationLabel(value: string) {
  return LOCATIONS.find((item) => item[0] === value)?.[1] ?? value;
}

export function monthStart(iso: string) {
  return `${iso.slice(0, 7)}-01`;
}

export function daysInMonth(iso: string) {
  const start = monthStart(iso);
  const [year, month] = start.split("-").map(Number);
  const next = month === 12 ? `${year + 1}-01-01` : `${year}-${String(month + 1).padStart(2, "0")}-01`;
  const dates: string[] = [];
  for (let cursor = start; cursor < next; cursor = addDays(cursor, 1)) dates.push(cursor);
  return dates;
}

export function layerEnabled(layer: SpanLayer, enabled: Record<TeamLayer, boolean>) {
  if (layer === "sickness_open" || layer === "sickness_closed") return enabled.sickness;
  return enabled[layer];
}

export function spanLabel(layer: SpanLayer) {
  if (layer === "holiday") return "Holiday";
  if (layer === "leave_request") return "Leave request";
  if (layer === "other_leave") return "Other leave";
  if (layer === "sickness_closed") return "Sickness closed";
  return "Sickness";
}

export function spanLetter(layer: SpanLayer) {
  if (layer === "holiday") return "H";
  if (layer === "leave_request") return "R";
  if (layer === "other_leave") return "O";
  return "S";
}

export function filterPeople(people: TeamPerson[], filters: TeamFilters) {
  const query = filters.q.trim().toLowerCase();
  return people.filter((person) => {
    if (query && !person.name.toLowerCase().includes(query)) return false;
    if (filters.department && person.department !== filters.department) return false;
    if (filters.team && person.team !== filters.team) return false;
    if (filters.location && person.location !== filters.location) return false;
    if (filters.approvees && !person.approvee) return false;
    return true;
  });
}

export function distinctValues(people: TeamPerson[], key: "department" | "team") {
  return [...new Set(people.map((person) => person[key]).filter(Boolean))].sort((left, right) => left.localeCompare(right));
}

/** Percentage box inside the month track. Halves occupy half a day. */
export function barBox(span: Pick<TeamSpan, "startsOn" | "endsOn" | "startHalf" | "endHalf">, days: string[]) {
  if (days.length === 0) return null;
  const first = days[0]!;
  const last = days[days.length - 1]!;
  if (span.endsOn < first || span.startsOn > last) return null;
  const start = span.startsOn < first ? first : span.startsOn;
  const end = span.endsOn > last ? last : span.endsOn;
  const startIndex = days.indexOf(start);
  const endIndex = days.indexOf(end);
  if (startIndex < 0 || endIndex < 0) return null;
  const startFrac = start === span.startsOn && span.startHalf ? 0.5 : 0;
  const endFrac = end === span.endsOn && span.endHalf ? 0.5 : 0;
  const left = (startIndex + startFrac) / days.length;
  const right = (endIndex + 1 - endFrac) / days.length;
  const width = Math.max(right - left, 0.5 / days.length);
  return { left: left * 100, width: width * 100 };
}

export function layoutLanes<T extends { startsOn: string; endsOn: string }>(items: T[]) {
  const sorted = [...items].sort((left, right) => left.startsOn.localeCompare(right.startsOn) || left.endsOn.localeCompare(right.endsOn));
  const laneEnds: string[] = [];
  return sorted.map((item) => {
    let lane = laneEnds.findIndex((end) => end < item.startsOn);
    if (lane < 0) {
      lane = laneEnds.length;
      laneEnds.push(item.endsOn);
    } else {
      laneEnds[lane] = item.endsOn;
    }
    return { ...item, lane };
  });
}

export function blackoutsForPerson(person: TeamPerson, blackouts: BlackoutWindow[]) {
  return blackouts.filter((item) => item.scope === "company" || item.department?.trim().toLowerCase() === person.department.trim().toLowerCase());
}

export function sampleTeamGrid(): TeamGrid {
  return {
    people: [
      { id: "emp-avery", name: "Avery Quinn", department: "Warehouse", team: "Fabricator", location: "warehouse", approvee: true },
      { id: "emp-blake", name: "Blake Morgan", department: "Installs", team: "Install engineer", location: "field", approvee: true },
      { id: "emp-li", name: "Li Wei", department: "Office", team: "Accounts", location: "office", approvee: false },
      { id: "emp-omar", name: "Omar Abdi", department: "Installs", team: "Install lead", location: "field", approvee: false },
    ],
    spans: [
      { id: "span-holiday", employeeId: "emp-avery", layer: "holiday", startsOn: "2026-12-07", endsOn: "2026-12-11", startHalf: false, endHalf: false, href: "/people/time-off?request=span-holiday" },
      { id: "span-request", employeeId: "emp-blake", layer: "leave_request", startsOn: "2026-12-16", endsOn: "2026-12-18", startHalf: false, endHalf: true, href: "/people/time-off?request=span-request" },
      { id: "span-other", employeeId: "emp-li", layer: "other_leave", startsOn: "2026-12-22", endsOn: "2026-12-23", startHalf: true, endHalf: false, href: null },
      { id: "span-sick-open", employeeId: "emp-omar", layer: "sickness_open", startsOn: "2026-12-03", endsOn: "2026-12-05", startHalf: false, endHalf: false, href: null },
      { id: "span-sick-closed", employeeId: "emp-avery", layer: "sickness_closed", startsOn: "2026-12-01", endsOn: "2026-12-01", startHalf: false, endHalf: false, href: "/people/team/emp-avery?tab=sickness" },
    ],
    bankHolidays: [
      { date: "2026-12-25", title: "Christmas Day", kind: "statutory" },
      { date: "2026-12-26", title: "Boxing Day", kind: "statutory" },
      { date: "2026-12-24", title: "Company shutdown", kind: "company" },
    ],
    blackouts: [
      { id: "bo-peak", scope: "company", department: null, startDate: "2026-12-01", endDate: "2026-12-24", label: "Peak install season" },
      { id: "bo-wh", scope: "department", department: "Warehouse", startDate: "2026-12-08", endDate: "2026-12-09", label: "Warehouse count" },
    ],
  };
}
