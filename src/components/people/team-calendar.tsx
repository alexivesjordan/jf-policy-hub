"use client";

import Link from "next/link";
import { useMemo, useState, type ComponentProps, type CSSProperties, type ReactNode } from "react";
import { format, parseISO } from "date-fns";
import { enGB } from "date-fns/locale";
import { ChevronLeft, ChevronRight, Filter, Search } from "lucide-react";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { coversDay, calendarTypeLabel, type CalendarItem } from "@/lib/company-calendar";
import { formatPulseDay } from "@/lib/hr/blackouts";
import {
  TEAM_LAYERS,
  barBox,
  blackoutsForPerson,
  daysInMonth,
  distinctValues,
  filterPeople,
  layerEnabled,
  layoutLanes,
  locationLabel,
  spanLabel,
  spanLetter,
  type SpanLayer,
  type TeamGrid,
  type TeamLayer,
} from "@/lib/hr/team-grid";
import { cn } from "@/lib/utils";

const LAYER_COPY: Record<TeamLayer, { letter: string; label: string }> = {
  holiday: { letter: "H", label: "Holiday" },
  leave_request: { letter: "R", label: "Leave requests" },
  other_leave: { letter: "O", label: "Other leave" },
  sickness: { letter: "S", label: "Sickness" },
  bank_holiday: { letter: "B", label: "Bank holidays" },
  blackout: { letter: "X", label: "Blackouts" },
};

function barClass(layer: SpanLayer) {
  if (layer === "holiday") return "bg-primary text-primary-foreground";
  if (layer === "leave_request") return "border border-dashed border-primary bg-primary/15 text-foreground";
  if (layer === "other_leave") return "border border-foreground/30 bg-foreground/10 text-foreground";
  if (layer === "sickness_open") return "bg-foreground text-background";
  return "border border-foreground/40 text-foreground";
}

function stripe(kind: "closed" | "company" | "department"): CSSProperties {
  const ink = kind === "company"
    ? "color-mix(in oklab, var(--red) 55%, transparent)"
    : "color-mix(in oklab, var(--ink) 35%, transparent)";
  return { backgroundImage: `repeating-linear-gradient(-45deg, ${ink} 0 3px, transparent 3px 7px)` };
}

export function PeopleCalendar({
  view,
  anchor,
  today,
  items,
  grid,
  children,
}: {
  view: "month" | "week" | "team";
  anchor: string;
  today: string;
  items: CalendarItem[];
  grid: TeamGrid;
  children?: ReactNode;
}) {
  const [query, setQuery] = useState("");
  const [department, setDepartment] = useState("");
  const [team, setTeam] = useState("");
  const [location, setLocation] = useState("");
  const [approvees, setApprovees] = useState(false);
  const [layers, setLayers] = useState<Record<TeamLayer, boolean>>({
    holiday: true,
    leave_request: true,
    other_leave: true,
    sickness: true,
    bank_holiday: true,
    blackout: true,
  });
  const days = daysInMonth(anchor);
  const people = useMemo(
    () => filterPeople(grid.people, { q: query, department, team, location, approvees }),
    [grid.people, query, department, team, location, approvees],
  );
  const filters = [department, team, location, approvees ? "approvees" : ""].filter(Boolean).length;
  const previous = shiftAnchor(anchor, view, -1);
  const next = shiftAnchor(anchor, view, 1);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-3">
        {view === "team" ? (
          <label className="relative min-w-56 flex-1">
            <span className="sr-only">Search</span>
            <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-grey" aria-hidden="true" />
            <input value={query} placeholder="Search" className="h-11 w-full rounded-full border border-line bg-field pr-3 pl-9 text-sm" onChange={(event) => setQuery(event.target.value)} />
          </label>
        ) : <div className="min-w-56 flex-1" />}
        {view === "team" ? (
          <Popover>
            <PopoverTrigger className="hover-chip inline-flex h-11 items-center gap-2 rounded-full border border-line bg-card px-4 text-sm font-semibold">
              <Filter className="size-4" aria-hidden="true" />
              Filter
              {filters ? <span className="rounded-full bg-ink px-1.5 text-xs text-paper">{filters}</span> : null}
            </PopoverTrigger>
            <PopoverContent align="start" className="w-72 space-y-3 p-4 text-sm">
              <SelectField label="Department" value={department} options={distinctValues(grid.people, "department")} onChange={setDepartment} />
              <SelectField label="Team" value={team} options={distinctValues(grid.people, "team")} onChange={setTeam} />
              <label className="block font-semibold">Location
                <select className="hover-surface mt-1 h-11 w-full rounded-2xl border border-line bg-field px-3" value={location} aria-label="Location" onChange={(event) => setLocation(event.target.value)}>
                  <option value="">All locations</option>
                  <option value="office">Office</option>
                  <option value="warehouse">Warehouse</option>
                  <option value="field">Field</option>
                </select>
              </label>
            </PopoverContent>
          </Popover>
        ) : null}
        <div className="ml-auto flex items-center gap-2">
          <Link href={hrefFor(previous, view)} className="hover-chip inline-flex size-11 items-center justify-center rounded-full border border-line" aria-label="Previous month">
            <ChevronLeft className="size-4" aria-hidden="true" />
          </Link>
          <p className="min-w-36 text-center font-display text-xl">{format(parseISO(anchor), "MMMM yyyy", { locale: enGB })}</p>
          <Link href={hrefFor(next, view)} className="hover-chip inline-flex size-11 items-center justify-center rounded-full border border-line" aria-label="Next month">
            <ChevronRight className="size-4" aria-hidden="true" />
          </Link>
        </div>
        {view === "team" ? <p className="text-sm text-grey">{people.length} {people.length === 1 ? "person" : "people"}</p> : null}
        {view === "team" ? (
          <label className="inline-flex h-11 items-center gap-2 rounded-full border border-line bg-card px-3 text-sm font-semibold">
            <input type="checkbox" checked={approvees} onChange={(event) => setApprovees(event.target.checked)} />
            Only my approvees
          </label>
        ) : null}
        <div className="inline-flex h-11 items-center rounded-full border border-line bg-card p-1" aria-label="Views">
          {(["month", "week", "team"] as const).map((item) => (
            <Link key={item} href={hrefFor(anchor, item)} data-view={item} aria-current={view === item ? "page" : undefined} className={cn("inline-flex h-9 items-center rounded-full px-3 text-sm font-semibold", view === item ? "bg-primary text-primary-foreground" : "hover-chip text-foreground")}>
              {item === "team" ? "Team" : item === "week" ? "Week" : "Month"}
            </Link>
          ))}
        </div>
      </div>

      {view === "team" ? (
        <>
          <div className="flex flex-wrap gap-2" role="group" aria-label="Layers">
            {TEAM_LAYERS.map((layer) => (
              <button
                key={layer}
                type="button"
                aria-pressed={layers[layer]}
                className={cn("hover-chip inline-flex h-9 items-center gap-2 rounded-full border px-3 text-xs font-semibold", layers[layer] ? "border-ink bg-card" : "border-line text-grey")}
                onClick={() => setLayers((current) => ({ ...current, [layer]: !current[layer] }))}
              >
                <Swatch layer={layer} />
                {LAYER_COPY[layer].label}
              </button>
            ))}
          </div>
          <TeamGridView days={days} today={today} people={people} grid={grid} layers={layers} />
          <Legend layers={layers} />
        </>
      ) : (
        <DayGrid view={view} anchor={anchor} today={today} items={items} />
      )}
      {children}
    </div>
  );
}

function TeamGridView({
  days,
  today,
  people,
  grid,
  layers,
}: {
  days: string[];
  today: string;
  people: TeamGrid["people"];
  grid: TeamGrid;
  layers: Record<TeamLayer, boolean>;
}) {
  const holidays = new Map<string, TeamGrid["bankHolidays"]>();
  if (layers.bank_holiday) {
    for (const holiday of grid.bankHolidays) {
      const list = holidays.get(holiday.date) ?? [];
      list.push(holiday);
      holidays.set(holiday.date, list);
    }
  }

  return (
    <>
      <div className="space-y-3 md:hidden">
        {people.length === 0 ? <p className="rounded-3xl border border-dashed border-line bg-card px-5 py-8 font-display text-xl">No one on this calendar</p> : people.map((person) => (
          <section key={person.id} className="rounded-3xl border border-line bg-card px-4 py-4">
            <h2 className="font-semibold">{person.name}</h2>
            <p className="text-xs text-grey">{[person.team, person.department, locationLabel(person.location)].filter(Boolean).join(" · ") || "—"}</p>
            <ul className="mt-3 space-y-2">
              {personEntries(person, grid, days, layers).map((entry) => (
                <li key={entry.id}>
                  <EntryLink href={entry.href} className="flex min-h-11 items-center gap-2 text-sm">
                    <Swatch layer={entry.swatch} />
                    <span>{entry.label}</span>
                    <span className="text-grey">{entry.when}</span>
                  </EntryLink>
                </li>
              ))}
            </ul>
          </section>
        ))}
      </div>
      <div className="hidden overflow-x-auto rounded-3xl border border-line bg-card md:block">
        <div className="min-w-[960px]">
          <div className="grid border-b border-line" style={{ gridTemplateColumns: `12rem repeat(${days.length}, minmax(0, 1fr))` }}>
            <div className="sticky left-0 z-20 bg-card" />
            {days.map((day) => {
              const marks = holidays.get(day) ?? [];
              const weekend = isWeekend(day);
              return (
                <div key={day} title={marks.map((mark) => mark.title).join(", ") || undefined} className={cn("relative px-0.5 py-2 text-center text-[11px] text-grey", weekend && "bg-foreground/[0.05]", day === today && "outline outline-2 -outline-offset-2 outline-primary")}>
                  <span className="font-semibold text-foreground">{Number(day.slice(8, 10))}</span>
                  {marks.length ? <span className="mt-0.5 block text-[10px] font-semibold text-foreground">{marks.some((mark) => mark.kind === "company") && marks.some((mark) => mark.kind === "statutory") ? "B C" : marks[0]?.kind === "company" ? "C" : "B"}</span> : null}
                </div>
              );
            })}
          </div>
          {people.length === 0 ? <p className="px-5 py-8 font-display text-xl">No one on this calendar</p> : people.map((person) => {
            const spans = layoutLanes(grid.spans.filter((span) => span.employeeId === person.id && layerEnabled(span.layer, layers) && barBox(span, days)));
            const blocks = layers.blackout ? blackoutsForPerson(person, grid.blackouts).flatMap((item) => {
              const box = barBox({ startsOn: item.startDate, endsOn: item.endDate, startHalf: false, endHalf: false }, days);
              return box ? [{ ...item, ...box }] : [];
            }) : [];
            const height = Math.max(52, 12 + Math.max(spans.length, 1) * 22);
            return (
              <div key={person.id} className="grid border-b border-line last:border-0" style={{ gridTemplateColumns: `12rem repeat(${days.length}, minmax(0, 1fr))` }}>
                <div className="sticky left-0 z-10 bg-card px-3 py-3">
                  <p className="truncate text-sm font-semibold">{person.name}</p>
                  <p className="truncate text-xs text-grey">{person.team || person.department || locationLabel(person.location) || "—"}</p>
                </div>
                <div className="relative" style={{ gridColumn: "2 / -1", minHeight: height }}>
                  {days.map((day, index) => (
                    <div key={day} className={cn("absolute inset-y-0 border-l border-line/80", isWeekend(day) && "bg-foreground/[0.05]", day === today && "outline outline-2 -outline-offset-2 outline-primary", holidays.has(day) && "bg-primary/10")} style={{ left: `${(index / days.length) * 100}%`, width: `${100 / days.length}%` }} />
                  ))}
                  {blocks.map((block) => (
                    <div key={block.id} title={`${block.label}. ${block.scope === "company" ? "Company blackout" : "Department blackout"}`} className="absolute top-1 h-4 rounded-full px-1 text-[10px] font-semibold" style={{ left: `${block.left}%`, width: `${block.width}%`, ...stripe(block.scope === "company" ? "company" : "department") }}>
                      <span className="sr-only">{block.label}</span>
                      {block.scope === "company" ? "X" : "D"}
                    </div>
                  ))}
                  {spans.map((span) => {
                    const box = barBox(span, days);
                    if (!box) return null;
                    const label = `${spanLabel(span.layer)}, ${person.name}, ${formatPulseDay(span.startsOn)} – ${formatPulseDay(span.endsOn)}`;
                    return (
                      <EntryLink
                        key={span.id}
                        href={span.href}
                        title={label}
                        data-layer={span.layer}
                        className={cn("absolute flex h-5 items-center overflow-hidden rounded-full px-1 text-[10px] font-semibold", barClass(span.layer))}
                        style={{ left: `${box.left}%`, width: `${box.width}%`, top: 22 + span.lane * 22, ...(span.layer === "sickness_closed" ? stripe("closed") : null) }}
                      >
                        <span aria-hidden="true">{spanLetter(span.layer)}</span>
                        <span className="sr-only">{label}</span>
                      </EntryLink>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </>
  );
}

function personEntries(person: TeamGrid["people"][number], grid: TeamGrid, days: string[], layers: Record<TeamLayer, boolean>) {
  const first = days[0] ?? "";
  const last = days[days.length - 1] ?? "";
  const spans = grid.spans.filter((span) => span.employeeId === person.id && layerEnabled(span.layer, layers) && span.endsOn >= first && span.startsOn <= last);
  const blocks = layers.blackout ? blackoutsForPerson(person, grid.blackouts).filter((item) => item.endDate >= first && item.startDate <= last) : [];
  const marks = layers.bank_holiday ? grid.bankHolidays.filter((item) => item.date >= first && item.date <= last) : [];
  return [
    ...spans.map((span) => ({ id: span.id, href: span.href, swatch: span.layer, label: spanLabel(span.layer), when: `${formatPulseDay(span.startsOn)} – ${formatPulseDay(span.endsOn)}` })),
    ...blocks.map((item) => ({ id: item.id, href: null, swatch: item.scope === "company" ? "blackout_company" as const : "blackout_department" as const, label: item.label, when: item.scope === "company" ? "Company blackout" : "Department blackout" })),
    ...marks.map((item) => ({ id: `${item.date}-${item.kind}`, href: null, swatch: item.kind === "company" ? "bank_company" as const : "bank_statutory" as const, label: item.title, when: item.kind === "company" ? "Company holiday" : "Statutory holiday" })),
  ];
}

function Legend({ layers }: { layers: Record<TeamLayer, boolean> }) {
  const items = [
    ["holiday", "H", "Holiday", "Approved annual leave"],
    ["leave_request", "R", "Leave request", "Asked for, not approved yet"],
    ["other_leave", "O", "Other leave", "Unpaid or other approved leave"],
    ["sickness", "S", "Sickness open", "Open sickness"],
    ["sickness_closed", "S", "Sickness closed", "Closed sickness, striped"],
    ["bank_statutory", "B", "Statutory holiday", "Bank holiday"],
    ["bank_company", "C", "Company holiday", "Company holiday"],
    ["blackout_company", "X", "Company blackout", "Company-wide blackout, striped"],
    ["blackout_department", "D", "Department blackout", "Department blackout, striped"],
  ] as const;
  return (
    <ul className="flex flex-wrap gap-x-4 gap-y-2 text-xs" aria-label="Legend">
      {items.filter((item) => {
        if (item[0] === "sickness_closed") return layers.sickness;
        if (item[0] === "bank_statutory" || item[0] === "bank_company") return layers.bank_holiday;
        if (item[0] === "blackout_company" || item[0] === "blackout_department") return layers.blackout;
        return layers[item[0] as TeamLayer];
      }).map((item) => (
        <li key={item[0]} className="inline-flex items-center gap-2" data-legend={item[0]}>
          <Swatch layer={item[0]} />
          <span className="font-semibold">{item[1]}</span>
          <span>{item[2]}</span>
          <span className="sr-only">{item[3]}</span>
        </li>
      ))}
    </ul>
  );
}

function Swatch({ layer }: { layer: string }) {
  const letter = layer === "holiday" ? "H"
    : layer === "leave_request" ? "R"
      : layer === "other_leave" ? "O"
        : layer === "sickness" || layer === "sickness_open" || layer === "sickness_closed" ? "S"
          : layer === "bank_holiday" || layer === "bank_statutory" ? "B"
            : layer === "bank_company" ? "C"
              : layer === "blackout_department" ? "D"
                : "X";
  const closed = layer === "sickness_closed" || layer.startsWith("blackout");
  return (
    <span aria-hidden="true" className={cn("inline-flex size-5 items-center justify-center rounded-full text-[10px] font-semibold", barClass(layer === "sickness" ? "sickness_open" : layer === "blackout" || layer.startsWith("blackout") || layer.startsWith("bank") ? "other_leave" : layer as SpanLayer), layer === "holiday" && "bg-primary text-primary-foreground")} style={closed ? stripe(layer === "blackout_company" || layer === "blackout" ? "company" : layer === "blackout_department" ? "department" : "closed") : undefined}>
      {letter}
    </span>
  );
}

function EntryLink({ href, className, children, ...props }: Omit<ComponentProps<"a">, "href"> & { href: string | null }) {
  if (!href) return <span {...props} className={className}>{children}</span>;
  return <Link href={href} {...props} className={className}>{children}</Link>;
}

function DayGrid({ view, anchor, today, items }: { view: "month" | "week"; anchor: string; today: string; items: CalendarItem[] }) {
  const days = view === "week" ? weekDays(anchor) : paddedMonth(anchor);
  return (
    <div className={cn("overflow-hidden rounded-3xl border border-line bg-card", view === "week" ? "grid md:grid-cols-7" : "grid grid-cols-7")}>
      {days.map((day) => {
        const key = format(day, "yyyy-MM-dd");
        const rows = items.filter((item) => coversDay(item, key));
        const inMonth = view === "week" || day.getMonth() === parseISO(anchor).getMonth();
        const weekend = day.getDay() === 0 || day.getDay() === 6;
        return (
          <div key={key} className={cn("min-h-24 border-b border-l border-line p-2", !inMonth && "opacity-50", weekend && "bg-foreground/[0.04]", key === today && "outline outline-2 -outline-offset-2 outline-primary")}>
            <p className="text-xs font-semibold">{format(day, "EEE d", { locale: enGB })}</p>
            <ul className="mt-1 space-y-1">
              {rows.map((row) => (
                <li key={`${row.source}-${row.id}`} className="truncate text-xs">
                  <span className="font-semibold">{row.name ?? "Company"}</span>
                  <span className="text-grey"> · {calendarTypeLabel(row.entryType)}</span>
                </li>
              ))}
            </ul>
          </div>
        );
      })}
    </div>
  );
}

function SelectField({ label, value, options, onChange }: { label: string; value: string; options: string[]; onChange: (value: string) => void }) {
  return (
    <label className="block font-semibold">{label}
      <select className="hover-surface mt-1 h-11 w-full rounded-2xl border border-line bg-field px-3" value={value} aria-label={label} onChange={(event) => onChange(event.target.value)}>
        <option value="">All</option>
        {options.map((option) => <option key={option} value={option}>{option}</option>)}
      </select>
    </label>
  );
}

function hrefFor(anchor: string, view: "month" | "week" | "team") {
  const search = new URLSearchParams();
  search.set("on", anchor);
  if (view !== "month") search.set("view", view);
  return `/people/calendar?${search.toString()}`;
}

function shiftAnchor(iso: string, view: "month" | "week" | "team", delta: number) {
  if (view === "week") {
    const date = parseISO(`${iso.slice(0, 10)}T12:00:00`);
    date.setDate(date.getDate() + delta * 7);
    return format(date, "yyyy-MM-dd");
  }
  return shiftMonth(iso, delta);
}

function shiftMonth(iso: string, delta: number) {
  const [year, month] = iso.slice(0, 7).split("-").map(Number);
  const date = new Date(Date.UTC(year!, (month ?? 1) - 1 + delta, 1));
  return date.toISOString().slice(0, 10);
}

function isWeekend(iso: string) {
  const date = parseISO(`${iso}T12:00:00`);
  return date.getDay() === 0 || date.getDay() === 6;
}

function weekDays(iso: string) {
  const anchor = parseISO(`${iso.slice(0, 10)}T12:00:00`);
  const mondayOffset = (anchor.getDay() + 6) % 7;
  const monday = new Date(anchor);
  monday.setDate(anchor.getDate() - mondayOffset);
  return Array.from({ length: 7 }, (_, index) => {
    const day = new Date(monday);
    day.setDate(monday.getDate() + index);
    return day;
  });
}

function paddedMonth(iso: string) {
  const days = daysInMonth(iso).map((day) => parseISO(`${day}T12:00:00`));
  const first = days[0]!;
  const lead = (first.getDay() + 6) % 7;
  const padded = [...days];
  for (let index = 0; index < lead; index += 1) {
    const day = new Date(first);
    day.setDate(first.getDate() - (lead - index));
    padded.unshift(day);
  }
  while (padded.length % 7 !== 0) {
    const last = padded[padded.length - 1]!;
    const day = new Date(last);
    day.setDate(last.getDate() + 1);
    padded.push(day);
  }
  return padded;
}
