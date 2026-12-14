"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useState, useSyncExternalStore } from "react";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import {
  HOUR_HEIGHT,
  type CalendarInterval,
  type ResourceCalendarEvent,
  type ResourceCalendarResource,
  applyResourceFilter,
  assignResourceColours,
  calendarHref,
  calendarStorageKey,
  compareEvents,
  eventChipLabel,
  eventText,
  formatClockRange,
  formatCalendarTitle,
  formatMinutes,
  gridBounds,
  groupEvents,
  initials,
  longDateLabel,
  monthChipWindow,
  monthGridDays,
  placeAllDay,
  placeTimedEvents,
  readStoredSelection,
  resolveSelection,
  shiftAnchor,
  weekdayLabel,
  dayNumber,
  weekendStorageKey,
  weekDays,
  zonedDateIso,
  zonedMinutes,
} from "@/lib/pulse/resource-calendar";
import { cn } from "@/lib/utils";

const LONDON = "Europe/London";

export function ResourceCalendar({
  calendarId,
  userId,
  basePath,
  anchor,
  today,
  view,
  resources,
  events,
}: {
  calendarId: string;
  userId: string;
  basePath: string;
  anchor: string;
  today: string;
  view: "week" | "month";
  resources: ResourceCalendarResource[];
  events: ResourceCalendarEvent[];
}) {
  const resourceIds = useMemo(() => resources.map((resource) => resource.id), [resources]);
  const selectionKey = calendarStorageKey(calendarId, userId);
  const weekendKey = weekendStorageKey(calendarId, userId);
  const storedSelection = useStorageValue(selectionKey);
  const storedWeekend = useStorageValue(weekendKey);
  const [tickedOverride, setTickedOverride] = useState<string[] | null>(null);
  const [weekendOverride, setWeekendOverride] = useState<boolean | null>(null);
  const ticked = tickedOverride ?? resolveSelection(readStoredSelection(storedSelection), resourceIds);
  const showWeekend = weekendOverride ?? storedWeekend === "1";
  const [now, setNow] = useState<Date | null>(null);
  const [openDay, setOpenDay] = useState<string | null>(null);

  function remember(nextTicked: string[], nextWeekend: boolean) {
    try {
      window.localStorage.setItem(selectionKey, JSON.stringify({ ticked: nextTicked, known: resourceIds }));
      window.localStorage.setItem(weekendKey, nextWeekend ? "1" : "0");
    } catch {
      // The choice still applies for this visit when storage is blocked.
    }
    setTickedOverride(nextTicked);
    setWeekendOverride(nextWeekend);
  }

  useEffect(() => {
    const tick = () => setNow(new Date());
    tick();
    const id = window.setInterval(tick, 60_000);
    return () => window.clearInterval(id);
  }, []);

  const colours = useMemo(() => assignResourceColours(resourceIds), [resourceIds]);
  const names = useMemo(() => new Map(resources.map((resource) => [resource.id, resource.name])), [resources]);
  const selected = useMemo(() => new Set(ticked ?? resourceIds), [ticked, resourceIds]);
  const visible = useMemo(() => applyResourceFilter(groupEvents(events), selected).sort(compareEvents), [events, selected]);
  const todayIso = now ? zonedDateIso(now, LONDON) : today;
  const week = weekDays(anchor, showWeekend);
  const monthDays = view === "month" ? monthGridDays(anchor) : [];
  const titleDays = view === "month" ? monthDays : week;
  const title = formatCalendarTitle(anchor, titleDays, view);
  const groups = resourceGroups(resources);

  function setGroup(ids: string[], on: boolean) {
    const next = new Set(ticked);
    for (const id of ids) {
      if (on) next.add(id);
      else next.delete(id);
    }
    remember(resourceIds.filter((id) => next.has(id)), showWeekend);
  }

  function toggleOne(id: string, on: boolean) {
    setGroup([id], on);
  }

  const openEvents = openDay ? visible.filter((event) => event.day === openDay).sort(compareEvents) : [];

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <Link className={pill()} href={calendarHref(basePath, todayIso, view)}>Today</Link>
        <Link className={pill()} href={calendarHref(basePath, shiftAnchor(anchor, view, -1), view)} aria-label={view === "month" ? "Previous month" : "Previous week"}>Previous</Link>
        <Link className={pill()} href={calendarHref(basePath, shiftAnchor(anchor, view, 1), view)} aria-label={view === "month" ? "Next month" : "Next week"}>Next</Link>
        <h2 className="min-w-0 font-display text-xl text-ink sm:text-2xl">{title}</h2>
        <div className="ml-auto flex flex-wrap items-center gap-2">
          {view === "week" ? (
            <button type="button" className={pill(showWeekend)} aria-pressed={showWeekend} onClick={() => remember(ticked, !showWeekend)}>
              Weekend
            </button>
          ) : null}
          <div className="inline-flex rounded-full border border-line p-0.5" role="group" aria-label="Calendar view">
            <Link className={pill(view === "week", true)} href={calendarHref(basePath, anchor, "week")} aria-current={view === "week" ? "page" : undefined}>Week</Link>
            <Link className={pill(view === "month", true)} href={calendarHref(basePath, anchor, "month")} aria-current={view === "month" ? "page" : undefined}>Month</Link>
          </div>
        </div>
      </div>

      <div className="overflow-hidden rounded-2xl border border-line bg-card">
        <div className="flex flex-col lg:grid lg:grid-cols-[13.5rem_minmax(0,1fr)]">
          <aside aria-label="Resources" className="border-b border-line lg:max-h-[calc(100dvh-12rem)] lg:overflow-y-auto lg:border-r lg:border-b-0">
            {groups.map((group) => (
              <ResourceGroup
                key={group.name}
                name={group.name}
                resources={group.resources}
                colours={colours}
                selected={selected}
                onToggle={toggleOne}
                onSet={setGroup}
              />
            ))}
          </aside>
          {view === "week" ? (
            <WeekView
              days={week}
              events={visible}
              names={names}
              colours={colours}
              today={todayIso}
              nowMinutes={now ? zonedMinutes(now, LONDON) : null}
            />
          ) : (
            <MonthView
              anchor={anchor}
              days={monthDays}
              events={visible}
              names={names}
              colours={colours}
              today={todayIso}
              onOpenDay={setOpenDay}
            />
          )}
        </div>
      </div>

      <Dialog open={openDay != null} onOpenChange={(open) => { if (!open) setOpenDay(null); }}>
        <DialogContent className="sm:max-w-md" aria-describedby={undefined}>
          <DialogHeader>
            <DialogTitle>{openDay ? longDateLabel(openDay) : "Day"}</DialogTitle>
          </DialogHeader>
          <ul className="max-h-80 space-y-1 overflow-y-auto">
            {openEvents.map((event) => (
              <li key={event.id}>
                <BookingBlock event={event} names={names} colours={colours} compact />
              </li>
            ))}
          </ul>
        </DialogContent>
      </Dialog>
    </div>
  );
}

function useStorageValue(key: string) {
  const subscribe = useCallback((onChange: () => void) => {
    const handler = (event: StorageEvent) => {
      if (event.key === key || event.key === null) onChange();
    };
    window.addEventListener("storage", handler);
    return () => window.removeEventListener("storage", handler);
  }, [key]);
  const read = useCallback(() => {
    try {
      return window.localStorage.getItem(key);
    } catch {
      return null;
    }
  }, [key]);
  return useSyncExternalStore(subscribe, read, emptyStorage);
}

function emptyStorage() {
  return null;
}

function pill(active = false, nested = false) {
  return cn(
    "hover-chip inline-flex min-h-11 items-center justify-center rounded-full px-4 text-sm font-semibold",
    nested && "min-h-10",
    active ? "bg-primary text-primary-foreground" : "border border-line bg-card text-ink",
  );
}

function resourceGroups(resources: ResourceCalendarResource[]) {
  const groups: { name: string; resources: ResourceCalendarResource[] }[] = [];
  for (const resource of resources) {
    const existing = groups.find((group) => group.name === resource.group);
    if (existing) existing.resources.push(resource);
    else groups.push({ name: resource.group, resources: [resource] });
  }
  return groups;
}

function ResourceGroup({
  name,
  resources,
  colours,
  selected,
  onToggle,
  onSet,
}: {
  name: string;
  resources: ResourceCalendarResource[];
  colours: Map<string, string>;
  selected: Set<string>;
  onToggle: (id: string, on: boolean) => void;
  onSet: (ids: string[], on: boolean) => void;
}) {
  const ids = resources.map((resource) => resource.id);
  return (
    <section aria-label={name} className="px-3 py-3">
      <div className="mb-1 flex items-center justify-between gap-2">
        <h3 className="text-xs font-semibold uppercase tracking-[0.14em] text-grey">{name}</h3>
        <div className="flex items-center gap-1">
          <button type="button" className="hover-surface min-h-8 rounded-full px-2 text-xs font-semibold text-grey" onClick={() => onSet(ids, true)}>All</button>
          <button type="button" className="hover-surface min-h-8 rounded-full px-2 text-xs font-semibold text-grey" onClick={() => onSet(ids, false)}>None</button>
        </div>
      </div>
      <ul>
        {resources.map((resource) => {
          const on = selected.has(resource.id);
          const colour = colours.get(resource.id) ?? "#525252";
          return (
            <li key={resource.id}>
              <label
                className="hover-surface flex min-h-11 cursor-pointer items-center gap-2 rounded-lg px-1"
                onClick={(event) => {
                  if ((event.target as HTMLElement).closest("[data-slot=checkbox]")) return;
                  event.preventDefault();
                  onToggle(resource.id, !on);
                }}
              >
                <Checkbox checked={on} onCheckedChange={(checked) => onToggle(resource.id, checked === true)} aria-label={resource.name} />
                <span className="size-2.5 shrink-0 rounded-full" style={{ background: colour }} aria-hidden />
                <span className="truncate text-sm font-medium text-ink">{resource.name}</span>
              </label>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

function WeekView({
  days,
  events,
  names,
  colours,
  today,
  nowMinutes,
}: {
  days: string[];
  events: CalendarInterval[];
  names: Map<string, string>;
  colours: Map<string, string>;
  today: string;
  nowMinutes: number | null;
}) {
  const timed = events.filter((event) => event.start != null && event.end != null && days.includes(event.day));
  const bounds = gridBounds(timed.flatMap((event) => (event.start == null || event.end == null ? [] : [{ start: event.start, end: event.end }])));
  const hours: number[] = [];
  for (let minute = bounds.start; minute < bounds.end; minute += 60) hours.push(minute);
  const height = ((bounds.end - bounds.start) / 60) * HOUR_HEIGHT;
  const bars = placeAllDay(events, days);
  const lanes = bars.reduce((max, bar) => Math.max(max, bar.lane + 1), 0);
  const template = `3.25rem repeat(${days.length}, minmax(4.75rem, 1fr))`;

  return (
    <div className="max-h-[calc(100dvh-14rem)] min-w-0 overflow-auto">
      <div className="min-w-max">
        <div className="sticky top-0 z-30 border-b border-line bg-card" style={{ display: "grid", gridTemplateColumns: template }}>
          <div />
          {days.map((day) => {
            const isToday = day === today;
            return (
              <div key={day} className={cn("border-l border-line px-2 py-2", isToday && "bg-selected")} aria-label={`${longDateLabel(day)}${isToday ? ", today" : ""}`}>
                <span className="block text-[11px] font-semibold uppercase tracking-wide text-grey">{weekdayLabel(day)}</span>
                <span className={cn("mt-1 inline-flex size-7 items-center justify-center text-sm font-semibold", isToday && "rounded-full bg-primary text-primary-foreground")}>
                  {dayNumber(day)}
                </span>
              </div>
            );
          })}
        </div>
        {lanes > 0 ? (
          <div className="border-b border-line" style={{ display: "grid", gridTemplateColumns: template, gridTemplateRows: `repeat(${lanes}, minmax(1.75rem, auto))` }}>
            <div className="px-1 py-1 text-[10px] font-semibold uppercase tracking-wide text-grey" style={{ gridRow: `1 / span ${lanes}` }}>All day</div>
            {days.map((day, index) => (
              <div key={day} className={cn("border-l border-line", day === today && "bg-selected")} style={{ gridColumn: index + 2, gridRow: `1 / span ${lanes}` }} />
            ))}
            {bars.map((bar) => (
              <div
                key={bar.id}
                className="z-10 my-0.5 min-w-0"
                style={{
                  gridColumn: `${bar.startIndex + 2} / span ${bar.span}`,
                  gridRow: bar.lane + 1,
                  width: `calc(${100 / bar.columns}% - 4px)`,
                  marginLeft: `calc(${bar.column} * (100% / ${bar.columns}) + 2px)`,
                  justifySelf: "start",
                }}
              >
                <BookingBlock event={{ ...bar, start: null, end: null }} names={names} colours={colours} compact />
              </div>
            ))}
          </div>
        ) : null}
        <div className="relative" style={{ height }}>
          <div className="absolute inset-0" style={{ display: "grid", gridTemplateColumns: template }}>
            <div className="relative">
              {hours.map((hour) => (
                <span
                  key={hour}
                  className="absolute right-1 text-[10px] font-medium text-grey tabular-nums"
                  style={{ top: ((hour - bounds.start) / 60) * HOUR_HEIGHT + 2 }}
                >
                  {formatMinutes(hour)}
                </span>
              ))}
            </div>
            {days.map((day) => (
              <DayColumn
                key={day}
                day={day}
                events={timed.filter((event) => event.day === day)}
                bounds={bounds}
                names={names}
                colours={colours}
                today={day === today}
                nowMinutes={day === today ? nowMinutes : null}
              />
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}

function DayColumn({
  day,
  events,
  bounds,
  names,
  colours,
  today,
  nowMinutes,
}: {
  day: string;
  events: CalendarInterval[];
  bounds: { start: number; end: number };
  names: Map<string, string>;
  colours: Map<string, string>;
  today: boolean;
  nowMinutes: number | null;
}) {
  const placements = new Map(
    placeTimedEvents(events.flatMap((event) => (event.start == null || event.end == null ? [] : [{ id: event.id, start: event.start, end: event.end }]))).map((item) => [item.id, item]),
  );
  const showNow = nowMinutes != null && nowMinutes >= bounds.start && nowMinutes <= bounds.end;
  return (
    <div className={cn("relative border-l border-line", today && "bg-selected")} role="group" aria-label={longDateLabel(day)}>
      {Array.from({ length: (bounds.end - bounds.start) / 60 }, (_, index) => (
        <div key={index}>
          <div className="pointer-events-none absolute inset-x-0 border-t border-line" style={{ top: index * HOUR_HEIGHT }} />
          <div className="pointer-events-none absolute inset-x-0 border-t border-dashed border-line/80" style={{ top: index * HOUR_HEIGHT + HOUR_HEIGHT / 2 }} />
        </div>
      ))}
      {events.map((event) => {
        if (event.start == null || event.end == null) return null;
        const place = placements.get(event.id);
        const top = ((event.start - bounds.start) / 60) * HOUR_HEIGHT;
        const height = Math.max(((event.end - event.start) / 60) * HOUR_HEIGHT - 3, 22);
        const columns = place?.columns ?? 1;
        const column = place?.column ?? 0;
        return (
          <div
            key={event.id}
            className="absolute z-10"
            style={{
              top: top + 1,
              height,
              left: `calc(${column} * (100% / ${columns}) + 2px)`,
              width: `calc(100% / ${columns} - 4px)`,
            }}
          >
            <BookingBlock event={event} names={names} colours={colours} compact={height < 48} className="h-full" />
          </div>
        );
      })}
      {showNow ? (
        <div className="pointer-events-none absolute inset-x-0 z-20" style={{ top: ((nowMinutes - bounds.start) / 60) * HOUR_HEIGHT }} aria-hidden>
          <div className="relative border-t-2 border-primary">
            <span className="absolute -top-1 left-0 size-2 rounded-full bg-primary" />
          </div>
        </div>
      ) : null}
    </div>
  );
}

function MonthView({
  anchor,
  days,
  events,
  names,
  colours,
  today,
  onOpenDay,
}: {
  anchor: string;
  days: string[];
  events: CalendarInterval[];
  names: Map<string, string>;
  colours: Map<string, string>;
  today: string;
  onOpenDay: (day: string) => void;
}) {
  const month = anchor.slice(0, 7);
  const headings = days.slice(0, 7);
  return (
    <div className="min-w-0 overflow-x-auto">
      <div className="grid min-w-[44rem] grid-cols-7 border-b border-line">
        {headings.map((day) => (
          <div key={day} className="px-2 py-2 text-[11px] font-semibold uppercase tracking-wide text-grey">{weekdayLabel(day)}</div>
        ))}
      </div>
      <div className="grid min-w-[44rem] grid-cols-7">
        {days.map((day) => {
          const inMonth = day.startsWith(month);
          const items = events.filter((event) => event.day === day).sort(compareEvents);
          const window = monthChipWindow(items.length);
          const isToday = day === today;
          return (
            <div key={day} className={cn("min-h-28 border-t border-r border-line p-1", !inMonth && "bg-mist", isToday && "bg-selected")} aria-label={longDateLabel(day)}>
              <div className="mb-1">
                <span className={cn("inline-flex size-6 items-center justify-center text-xs font-semibold", isToday && "rounded-full bg-primary text-primary-foreground", !inMonth && !isToday && "text-grey")}>
                  {dayNumber(day)}
                </span>
              </div>
              <ul className="space-y-0.5">
                {items.slice(0, window.shown).map((event) => (
                  <li key={event.id}>
                    <BookingBlock event={event} names={names} colours={colours} compact />
                  </li>
                ))}
              </ul>
              {window.more > 0 ? (
                <button type="button" className="hover-surface mt-0.5 w-full rounded px-1 py-0.5 text-left text-xs font-semibold text-grey" aria-haspopup="dialog" onClick={() => onOpenDay(day)}>
                  +{window.more} more
                </button>
              ) : null}
            </div>
          );
        })}
      </div>
    </div>
  );
}

function BookingBlock({
  event,
  names,
  colours,
  compact,
  className,
}: {
  event: Pick<CalendarInterval, "kind" | "label" | "href" | "resourceIds" | "start" | "end">;
  names: Map<string, string>;
  colours: Map<string, string>;
  compact?: boolean;
  className?: string;
}) {
  const resources = event.resourceIds.map((id) => ({
    id,
    name: names.get(id) ?? "Resource",
    colour: colours.get(id) ?? "#525252",
  }));
  const { text } = eventText(event.label, event.start);
  const range = event.start != null && event.end != null ? formatClockRange(event.start, event.end) : null;
  const chip = eventChipLabel(event);
  const accessible = [chip, resources.map((resource) => resource.name).join(", ")].filter(Boolean).join(", ");
  const single = resources.length === 1 ? resources[0]?.colour : null;
  const style = single
    ? { background: `color-mix(in oklab, ${single} 18%, var(--card))`, boxShadow: `inset 3px 0 0 ${single}` }
    : { background: "color-mix(in oklab, var(--ink) 6%, var(--card))" };
  const body = (
    <>
      {resources.length > 1 ? (
        <span className="mb-0.5 flex flex-wrap gap-0.5">
          {resources.map((resource) => (
            <span key={resource.id} className="inline-flex h-4 min-w-4 items-center justify-center rounded-full px-0.5 text-[9px] font-bold leading-none text-white" style={{ background: resource.colour }}>
              <span className="sr-only">{resource.name}</span>
              <span aria-hidden>{initials(resource.name)}</span>
            </span>
          ))}
        </span>
      ) : null}
      <span className={cn("block truncate", event.kind === "absence" && "italic")}>{compact ? chip : text}</span>
      {!compact && range ? <span className="block truncate text-[10px] font-medium opacity-75">{range}</span> : null}
    </>
  );
  const classes = cn("block min-w-0 overflow-hidden rounded-md px-1.5 py-0.5 text-left text-xs font-semibold leading-4 text-ink", className);
  if (!event.href) return <div className={classes} style={style} title={accessible} aria-label={accessible}>{body}</div>;
  return <Link href={event.href} className={classes} style={style} title={accessible} aria-label={accessible}>{body}</Link>;
}
