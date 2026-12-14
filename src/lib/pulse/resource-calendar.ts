/**
 * Shared resource calendar for Pulse.
 * Operations schedule uses it now. Installs and HR leave can pass their own
 * resources and bookings later. This module is presentation math only.
 */

export const HOUR_HEIGHT = 52;
export const DAY_START_MINUTES = 7 * 60;
export const DAY_END_MINUTES = 19 * 60;
export const MONTH_VISIBLE_CHIPS = 3;
export const SCHEDULE_RANGE_DAYS = 21;

const RESOURCE_COLOURS = [
  "#ce0037",
  "#0f6e56",
  "#1d4ed8",
  "#9a3412",
  "#6d28d9",
  "#0e7490",
  "#be123c",
  "#3f6212",
  "#1e3a8a",
  "#c2410c",
  "#0369a1",
  "#7c3aed",
] as const;

export type ResourceCalendarResource = {
  id: string;
  name: string;
  group: string;
};

export type ResourceCalendarEvent = {
  resourceId: string;
  day: string;
  kind: string;
  label: string;
  href: string | null;
  startsAt?: string | null;
  endsAt?: string | null;
  durationMinutes?: number | null;
  eventKey?: string | null;
  allDay?: boolean;
};

export type CalendarInterval = {
  id: string;
  eventKey: string;
  day: string;
  kind: string;
  label: string;
  href: string | null;
  resourceIds: string[];
  start: number | null;
  end: number | null;
};

export type TimedPlacement = {
  id: string;
  column: number;
  columns: number;
};

export type AllDayBar = {
  id: string;
  eventKey: string;
  day: string;
  kind: string;
  label: string;
  href: string | null;
  resourceIds: string[];
  startIndex: number;
  span: number;
  lane: number;
  column: number;
  columns: number;
};

export type StoredSelection = {
  ticked: string[];
  known: string[];
};

export function parseIsoDate(iso: string) {
  const [year, month, day] = iso.slice(0, 10).split("-").map(Number);
  return new Date(year || 1970, (month || 1) - 1, day || 1, 12, 0, 0, 0);
}

export function formatIso(date: Date) {
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${date.getFullYear()}-${month}-${day}`;
}

export function clockToMinutes(value: string | null | undefined) {
  if (!value) return null;
  const match = /^(\d{1,2}):(\d{2})/.exec(value.trim());
  if (!match) return null;
  const hours = Number(match[1]);
  const minutes = Number(match[2]);
  if (hours > 23 || minutes > 59) return null;
  return hours * 60 + minutes;
}

export function formatMinutes(minutes: number) {
  const clamped = Math.max(0, Math.min(24 * 60, Math.floor(minutes)));
  const hours = Math.floor(clamped / 60) % 24;
  const rest = clamped % 60;
  return `${String(hours).padStart(2, "0")}:${String(rest).padStart(2, "0")}`;
}

export function resolveEnd(start: number | null, endsAt: string | null | undefined, durationMinutes: number | null | undefined) {
  if (start == null) return null;
  const explicit = clockToMinutes(endsAt);
  if (explicit != null && explicit > start) return Math.min(24 * 60, explicit);
  if (explicit != null && explicit <= start) return 24 * 60;
  if (durationMinutes != null && durationMinutes > 0) return Math.min(24 * 60, start + durationMinutes);
  return Math.min(24 * 60, start + 60);
}

export function eventIdentity(event: ResourceCalendarEvent) {
  const key = event.eventKey?.trim();
  if (key) return key;
  const href = event.href?.trim();
  if (href) return href;
  return `${event.kind}:${event.resourceId}:${event.label}`;
}

function inferredStart(event: ResourceCalendarEvent) {
  const explicit = clockToMinutes(event.startsAt);
  if (explicit != null) return explicit;
  const match = /\b(\d{2}:\d{2})\b/.exec(event.label);
  return match ? clockToMinutes(match[1]) : null;
}

export function groupEvents(events: ResourceCalendarEvent[]): CalendarInterval[] {
  const map = new Map<string, CalendarInterval>();
  for (const event of events) {
    const day = event.day.slice(0, 10);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) continue;
    const eventKey = eventIdentity(event);
    const id = `${eventKey}|${day}`;
    const start = event.allDay ? null : inferredStart(event);
    const end = event.allDay ? null : resolveEnd(start, event.endsAt, event.durationMinutes);
    const existing = map.get(id);
    if (!existing) {
      map.set(id, {
        id,
        eventKey,
        day,
        kind: event.kind,
        label: event.label,
        href: event.href,
        resourceIds: event.resourceId ? [event.resourceId] : [],
        start,
        end,
      });
      continue;
    }
    if (event.resourceId && !existing.resourceIds.includes(event.resourceId)) existing.resourceIds.push(event.resourceId);
    if (!event.allDay && existing.start == null && start != null) {
      existing.start = start;
      existing.end = end;
    }
    if (event.allDay) {
      existing.start = null;
      existing.end = null;
    }
    if (!existing.href && event.href) existing.href = event.href;
  }
  return [...map.values()];
}

export function applyResourceFilter(events: CalendarInterval[], selected: Set<string>) {
  return events.flatMap((event) => {
    const resourceIds = event.resourceIds.filter((id) => selected.has(id));
    if (resourceIds.length === 0) return [];
    return [{ ...event, resourceIds }];
  });
}

export function compareEvents(a: CalendarInterval, b: CalendarInterval) {
  if (a.start == null && b.start != null) return -1;
  if (a.start != null && b.start == null) return 1;
  if (a.start != null && b.start != null && a.start !== b.start) return a.start - b.start;
  return a.label.localeCompare(b.label, "en-GB");
}

export function weekDays(anchorIso: string, showWeekend: boolean) {
  const anchor = parseIsoDate(anchorIso);
  const weekday = anchor.getDay();
  const mondayOffset = weekday === 0 ? -6 : 1 - weekday;
  const monday = new Date(anchor);
  monday.setDate(anchor.getDate() + mondayOffset);
  const count = showWeekend ? 7 : 5;
  return Array.from({ length: count }, (_, index) => {
    const date = new Date(monday);
    date.setDate(monday.getDate() + index);
    return formatIso(date);
  });
}

export function monthGridDays(anchorIso: string) {
  const anchor = parseIsoDate(anchorIso);
  const first = formatIso(new Date(anchor.getFullYear(), anchor.getMonth(), 1, 12));
  const last = formatIso(new Date(anchor.getFullYear(), anchor.getMonth() + 1, 0, 12));
  const start = parseIsoDate(weekDays(first, true)[0]);
  const end = parseIsoDate(weekDays(last, true)[6]);
  const days: string[] = [];
  const cursor = new Date(start);
  while (cursor <= end && days.length < 42) {
    days.push(formatIso(cursor));
    cursor.setDate(cursor.getDate() + 1);
  }
  return days;
}

export function shiftAnchor(anchorIso: string, view: "week" | "month", direction: -1 | 1) {
  const date = parseIsoDate(anchorIso);
  if (view === "month") date.setMonth(date.getMonth() + direction);
  else date.setDate(date.getDate() + direction * 7);
  return formatIso(date);
}

export function formatCalendarTitle(anchorIso: string, days: string[], view: "week" | "month") {
  if (view === "month") {
    return new Intl.DateTimeFormat("en-GB", { month: "long", year: "numeric" }).format(parseIsoDate(anchorIso));
  }
  const first = parseIsoDate(days[0] ?? anchorIso);
  const last = parseIsoDate(days[days.length - 1] ?? anchorIso);
  const month = new Intl.DateTimeFormat("en-GB", { month: "long" });
  const sameMonth = first.getMonth() === last.getMonth() && first.getFullYear() === last.getFullYear();
  const sameYear = first.getFullYear() === last.getFullYear();
  if (sameMonth) return `${month.format(first)} ${first.getDate()}–${last.getDate()}, ${first.getFullYear()}`;
  if (sameYear) return `${month.format(first)} ${first.getDate()} – ${month.format(last)} ${last.getDate()}, ${first.getFullYear()}`;
  return `${month.format(first)} ${first.getDate()}, ${first.getFullYear()} – ${month.format(last)} ${last.getDate()}, ${last.getFullYear()}`;
}

export function longDateLabel(iso: string) {
  return new Intl.DateTimeFormat("en-GB", { weekday: "long", day: "numeric", month: "long", year: "numeric" }).format(parseIsoDate(iso));
}

export function weekdayLabel(iso: string) {
  return new Intl.DateTimeFormat("en-GB", { weekday: "short" }).format(parseIsoDate(iso));
}

export function dayNumber(iso: string) {
  return parseIsoDate(iso).getDate();
}

export function eventText(label: string, start: number | null) {
  const time = start == null ? null : formatMinutes(start);
  let text = label.replaceAll("_", " ").replace(/\s+/g, " ").trim();
  if (time) text = text.replace(new RegExp(`\\s*${time}\\b`), "").replace(/\s+/g, " ").trim();
  if (text && text[0] === text[0].toLowerCase()) text = `${text[0].toUpperCase()}${text.slice(1)}`;
  return { time, text: text || label };
}

export function eventChipLabel(event: Pick<CalendarInterval, "label" | "start">) {
  const { time, text } = eventText(event.label, event.start);
  return time ? `${time} ${text}` : text;
}

export function formatClockRange(start: number, end: number) {
  return `${formatMinutes(start)}–${formatMinutes(end)}`;
}

export function initials(name: string) {
  const head = (name.split("·")[0] ?? name).trim();
  const parts = head.split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "?";
  if (parts.length === 1) {
    const token = parts[0].replace(/[^A-Za-z0-9]/g, "");
    return (token.slice(0, 2) || "?").toUpperCase();
  }
  if (/\d/.test(parts[0])) {
    const letters = parts[0].replace(/[^A-Za-z]/g, "");
    return (letters.slice(0, 2) || parts[0].slice(0, 2)).toUpperCase();
  }
  const first = parts[0].replace(/[^A-Za-z]/g, "")[0] ?? "";
  const last = parts[parts.length - 1].replace(/[^A-Za-z]/g, "")[0] ?? "";
  return (first + last).toUpperCase() || "?";
}

export function assignResourceColours(ids: string[]) {
  const used = new Set<string>();
  const colours = new Map<string, string>();
  for (const id of ids) {
    let hash = 0;
    for (let index = 0; index < id.length; index += 1) hash = (hash * 33 + id.charCodeAt(index)) >>> 0;
    let colour: string = RESOURCE_COLOURS[hash % RESOURCE_COLOURS.length];
    let guard = 0;
    while (used.has(colour) && guard < RESOURCE_COLOURS.length) {
      hash += 1;
      colour = RESOURCE_COLOURS[hash % RESOURCE_COLOURS.length];
      guard += 1;
    }
    used.add(colour);
    colours.set(id, colour);
  }
  return colours;
}

export function gridBounds(events: { start: number; end: number }[]) {
  let start = DAY_START_MINUTES;
  let end = DAY_END_MINUTES;
  for (const event of events) {
    start = Math.min(start, Math.floor(event.start / 60) * 60);
    end = Math.max(end, Math.ceil(event.end / 60) * 60);
  }
  start = Math.max(0, start);
  end = Math.min(24 * 60, Math.max(end, start + 60));
  return { start, end };
}

export function placeTimedEvents(events: { id: string; start: number; end: number }[]): TimedPlacement[] {
  const sorted = [...events].sort((a, b) => a.start - b.start || b.end - a.end || a.id.localeCompare(b.id));
  const clusters: typeof sorted[] = [];
  let current: typeof sorted = [];
  let clusterEnd = -1;
  for (const event of sorted) {
    if (current.length === 0 || event.start < clusterEnd) {
      current.push(event);
      clusterEnd = Math.max(clusterEnd, event.end);
    } else {
      clusters.push(current);
      current = [event];
      clusterEnd = event.end;
    }
  }
  if (current.length > 0) clusters.push(current);

  const placed: TimedPlacement[] = [];
  for (const cluster of clusters) {
    const columnEnds: number[] = [];
    const assignments: { id: string; column: number }[] = [];
    for (const event of cluster) {
      let column = columnEnds.findIndex((end) => end <= event.start);
      if (column === -1) {
        column = columnEnds.length;
        columnEnds.push(event.end);
      } else {
        columnEnds[column] = event.end;
      }
      assignments.push({ id: event.id, column });
    }
    for (const assignment of assignments) {
      placed.push({ id: assignment.id, column: assignment.column, columns: columnEnds.length });
    }
  }
  return placed;
}

export function placeAllDay(events: CalendarInterval[], days: string[]): AllDayBar[] {
  const allDay = events.filter((event) => event.start == null && days.includes(event.day));
  const byKey = new Map<string, CalendarInterval[]>();
  for (const event of allDay) {
    const list = byKey.get(event.eventKey) ?? [];
    list.push(event);
    byKey.set(event.eventKey, list);
  }
  const bars: Omit<AllDayBar, "lane" | "column" | "columns">[] = [];
  for (const [eventKey, list] of byKey) {
    const indexes = [...new Set(list.map((event) => days.indexOf(event.day)).filter((index) => index >= 0))].sort((a, b) => a - b);
    if (indexes.length === 0) continue;
    let runStart = indexes[0];
    let previous = indexes[0];
    const flush = (runEnd: number) => {
      const inRun = list.filter((event) => {
        const index = days.indexOf(event.day);
        return index >= runStart && index <= runEnd;
      });
      const sample = inRun[0] ?? list[0];
      bars.push({
        id: `${eventKey}:${runStart}:${runEnd}`,
        eventKey,
        day: days[runStart] ?? sample.day,
        kind: sample.kind,
        label: sample.label,
        href: sample.href,
        resourceIds: [...new Set(inRun.flatMap((event) => event.resourceIds))],
        startIndex: runStart,
        span: runEnd - runStart + 1,
      });
    };
    for (let index = 1; index < indexes.length; index += 1) {
      if (indexes[index] === previous + 1) previous = indexes[index];
      else {
        flush(previous);
        runStart = indexes[index];
        previous = indexes[index];
      }
    }
    flush(previous);
  }

  const slots: { end: number; resourceIds: string[] }[] = [];
  const placed: AllDayBar[] = [];
  const sorted = bars.sort((a, b) => a.startIndex - b.startIndex || b.span - a.span || a.label.localeCompare(b.label, "en-GB"));
  for (const bar of sorted) {
    const endIndex = bar.startIndex + bar.span - 1;
    const free = slots.findIndex((slot) => slot.end < bar.startIndex);
    let lane = free;
    if (lane === -1) {
      lane = slots.findIndex((slot) => slot.resourceIds.some((id) => bar.resourceIds.includes(id)));
    }
    if (lane === -1) {
      lane = slots.length;
      slots.push({ end: endIndex, resourceIds: [...bar.resourceIds] });
    } else if (free !== -1) {
      slots[lane] = { end: endIndex, resourceIds: [...bar.resourceIds] };
    } else {
      slots[lane].end = Math.max(slots[lane].end, endIndex);
      slots[lane].resourceIds = [...new Set([...slots[lane].resourceIds, ...bar.resourceIds])];
    }
    placed.push({ ...bar, lane, column: 0, columns: 1 });
  }
  for (const lane of new Set(placed.map((bar) => bar.lane))) {
    assignAllDayColumns(placed.filter((bar) => bar.lane === lane));
  }
  return placed;
}

function assignAllDayColumns(bars: AllDayBar[]) {
  const sorted = [...bars].sort((a, b) => a.startIndex - b.startIndex || b.span - a.span || a.id.localeCompare(b.id));
  const clusters: AllDayBar[][] = [];
  let current: AllDayBar[] = [];
  let clusterEnd = -1;
  for (const bar of sorted) {
    const end = bar.startIndex + bar.span - 1;
    if (current.length === 0 || bar.startIndex <= clusterEnd) {
      current.push(bar);
      clusterEnd = Math.max(clusterEnd, end);
    } else {
      clusters.push(current);
      current = [bar];
      clusterEnd = end;
    }
  }
  if (current.length > 0) clusters.push(current);
  for (const cluster of clusters) {
    const columnEnds: number[] = [];
    const assignments: { id: string; column: number }[] = [];
    for (const bar of cluster) {
      const end = bar.startIndex + bar.span - 1;
      let column = columnEnds.findIndex((value) => value < bar.startIndex);
      if (column === -1) {
        column = columnEnds.length;
        columnEnds.push(end);
      } else {
        columnEnds[column] = end;
      }
      assignments.push({ id: bar.id, column });
    }
    for (const assignment of assignments) {
      const bar = bars.find((item) => item.id === assignment.id);
      if (!bar) continue;
      bar.column = assignment.column;
      bar.columns = columnEnds.length;
    }
  }
}

export function monthChipWindow(count: number, limit = MONTH_VISIBLE_CHIPS) {
  if (count <= limit) return { shown: count, more: 0 };
  return { shown: limit, more: count - limit };
}

export function readStoredSelection(raw: string | null): StoredSelection | null {
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return null;
    const row = parsed as Record<string, unknown>;
    if (!Array.isArray(row.ticked) || !Array.isArray(row.known)) return null;
    return {
      ticked: row.ticked.filter((item): item is string => typeof item === "string"),
      known: row.known.filter((item): item is string => typeof item === "string"),
    };
  } catch {
    return null;
  }
}

export function resolveSelection(stored: StoredSelection | null, resourceIds: string[]) {
  if (!stored) return [...resourceIds];
  const known = new Set(stored.known);
  const ticked = new Set(stored.ticked);
  return resourceIds.filter((id) => (known.has(id) ? ticked.has(id) : true));
}

export function calendarStorageKey(calendarId: string, userId: string) {
  return `pulse.resource-calendar.${calendarId}.${userId}`;
}

export function weekendStorageKey(calendarId: string, userId: string) {
  return `pulse.resource-calendar.${calendarId}.${userId}.weekend`;
}

export function zonedDateIso(now: Date, timeZone: string) {
  return new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" }).format(now);
}

export function zonedMinutes(now: Date, timeZone: string) {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone,
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(now);
  const hour = Number(parts.find((part) => part.type === "hour")?.value ?? "0");
  const minute = Number(parts.find((part) => part.type === "minute")?.value ?? "0");
  if (!Number.isFinite(hour) || !Number.isFinite(minute)) return 0;
  return (hour % 24) * 60 + Math.min(59, Math.max(0, minute));
}

export function dateSlices(from: string, to: string, maxSpanDays: number) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(from) || !/^\d{4}-\d{2}-\d{2}$/.test(to) || maxSpanDays < 1) return [{ from, to }];
  const end = parseIsoDate(to);
  let cursor = parseIsoDate(from);
  if (cursor > end) return [{ from, to }];
  const slices: { from: string; to: string }[] = [];
  while (cursor <= end && slices.length < 8) {
    const sliceEnd = new Date(cursor);
    sliceEnd.setDate(sliceEnd.getDate() + maxSpanDays);
    const capped = sliceEnd < end ? sliceEnd : end;
    slices.push({ from: formatIso(cursor), to: formatIso(capped) });
    const next = new Date(capped);
    next.setDate(next.getDate() + 1);
    cursor = next;
  }
  return slices;
}

export function calendarHref(basePath: string, on: string, view: "week" | "month") {
  const params = new URLSearchParams();
  params.set("on", on);
  if (view === "month") params.set("view", "month");
  return `${basePath}?${params.toString()}`;
}
