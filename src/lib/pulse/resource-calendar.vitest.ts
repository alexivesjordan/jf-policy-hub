import { describe, expect, it } from "vitest";
import {
  applyResourceFilter,
  assignResourceColours,
  calendarHref,
  dateSlices,
  eventChipLabel,
  formatCalendarTitle,
  gridBounds,
  groupEvents,
  initials,
  monthChipWindow,
  monthGridDays,
  placeAllDay,
  placeTimedEvents,
  readStoredSelection,
  resolveEnd,
  resolveSelection,
  shiftAnchor,
  weekDays,
  zonedDateIso,
  zonedMinutes,
  type ResourceCalendarEvent,
} from "@/lib/pulse/resource-calendar";
import { DEMO_CHRISTIAN, DEMO_CRAFTER, DEMO_LEWIS, buildDemoSchedule } from "@/lib/pulse/schedule-demo";

const lewis = DEMO_LEWIS;
const christian = DEMO_CHRISTIAN;

function visit(resourceId: string, overrides: Partial<ResourceCalendarEvent> = {}): ResourceCalendarEvent {
  return {
    resourceId,
    day: "2026-12-10",
    kind: "service",
    label: "Service 11:00 · Training Station",
    href: "/service/visits/visit-1",
    startsAt: "11:00",
    endsAt: "12:30",
    durationMinutes: 90,
    eventKey: "visit:visit-1",
    ...overrides,
  };
}

describe("resource calendar", () => {
  it("titles a Monday to Friday week like Outlook", () => {
    const days = weekDays("2026-12-10", false);
    expect(days).toEqual(["2026-12-07", "2026-12-08", "2026-12-09", "2026-12-10", "2026-12-11"]);
    expect(formatCalendarTitle("2026-12-10", days, "week")).toBe("December 7–11, 2026");
    expect(formatCalendarTitle("2026-12-10", weekDays("2026-12-10", true), "week")).toBe("December 7–13, 2026");
    expect(formatCalendarTitle("2026-12-10", monthGridDays("2026-12-10"), "month")).toBe("December 2026");
  });

  it("names a week that crosses a month", () => {
    expect(formatCalendarTitle("2026-11-30", weekDays("2026-11-30", false), "week")).toBe("November 30 – December 4, 2026");
    expect(shiftAnchor("2026-12-10", "week", 1)).toBe("2026-12-17");
    expect(shiftAnchor("2026-12-10", "month", -1)).toBe("2026-11-10");
    expect(calendarHref("/operations/schedule", "2026-12-10", "week")).toBe("/operations/schedule?on=2026-12-10");
    expect(calendarHref("/operations/schedule", "2026-12-10", "month")).toBe("/operations/schedule?on=2026-12-10&view=month");
  });

  it("builds a month grid that contains the month", () => {
    const days = monthGridDays("2026-12-10");
    expect(days.length % 7).toBe(0);
    expect(days[0]).toBe("2026-11-30");
    expect(days.at(-1)).toBe("2027-01-03");
    expect(days).toContain("2026-12-01");
    expect(days).toContain("2026-12-31");
  });

  it("shows one booking when several resources share it", () => {
    const grouped = groupEvents([
      visit(lewis),
      visit(christian),
      visit("van-bv70", { kind: "booking", label: "EXAMPLE-00490", href: "/operations/installs/job-1", startsAt: null, endsAt: null, durationMinutes: null, eventKey: "install:job-1" }),
    ]);
    const shared = grouped.find((event) => event.eventKey === "visit:visit-1");
    expect(grouped).toHaveLength(2);
    expect(shared?.resourceIds).toEqual([lewis, christian]);
    expect(shared?.start).toBe(11 * 60);
    expect(shared?.end).toBe(12 * 60 + 30);
    const christianOnly = applyResourceFilter(grouped, new Set([christian]));
    expect(christianOnly.map((event) => event.eventKey)).toEqual(["visit:visit-1"]);
    expect(christianOnly[0]?.resourceIds).toEqual([christian]);
    expect(applyResourceFilter(grouped, new Set())).toEqual([]);
  });

  it("keeps separate people on separate absences", () => {
    const grouped = groupEvents([
      { resourceId: lewis, day: "2026-12-11", kind: "absence", label: "leave", href: null },
      { resourceId: christian, day: "2026-12-11", kind: "absence", label: "leave", href: null },
    ]);
    expect(grouped).toHaveLength(2);
    expect(eventChipLabel(grouped[0])).toBe("Leave");
  });

  it("sizes a block from the end time, then the duration, then one hour", () => {
    expect(resolveEnd(9 * 60 + 30, "11:00", 200)).toBe(11 * 60);
    expect(resolveEnd(9 * 60 + 30, null, 90)).toBe(11 * 60);
    expect(resolveEnd(9 * 60, null, null)).toBe(10 * 60);
    const inferred = groupEvents([visit(lewis, { startsAt: null, endsAt: null, durationMinutes: null })]);
    expect(inferred[0]?.start).toBe(11 * 60);
    expect(inferred[0]?.end).toBe(12 * 60);
    expect(eventChipLabel(inferred[0])).toBe("11:00 Service · Training Station");
  });

  it("puts overlapping bookings side by side and stacks bookings that only touch", () => {
    const overlap = placeTimedEvents([
      { id: "a", start: 11 * 60, end: 12 * 60 + 30 },
      { id: "b", start: 11 * 60 + 30, end: 13 * 60 },
    ]);
    expect(overlap.map((item) => item.columns)).toEqual([2, 2]);
    expect(new Set(overlap.map((item) => item.column)).size).toBe(2);
    const touching = placeTimedEvents([
      { id: "a", start: 11 * 60, end: 12 * 60 },
      { id: "b", start: 12 * 60, end: 13 * 60 },
    ]);
    expect(touching.map((item) => item.columns)).toEqual([1, 1]);
  });

  it("spans an all-day install across consecutive days and lanes a clash", () => {
    const days = ["2026-12-07", "2026-12-08", "2026-12-09"];
    const install = (day: string, resourceId: string) => ({
      id: `install:1|${day}`,
      eventKey: "install:1",
      day,
      kind: "job",
      label: "EXAMPLE-00490",
      href: "/operations/installs/1",
      resourceIds: [resourceId],
      start: null,
      end: null,
    });
    const bars = placeAllDay([
      install("2026-12-07", lewis),
      install("2026-12-08", lewis),
      install("2026-12-09", christian),
      { ...install("2026-12-08", "van"), id: "other|2026-12-08", eventKey: "install:2", label: "SO-1002" },
    ], days);
    const spanned = bars.find((bar) => bar.eventKey === "install:1");
    expect(spanned).toMatchObject({ startIndex: 0, span: 3, resourceIds: [lewis, christian] });
    expect(new Set(bars.map((bar) => bar.lane)).size).toBe(2);
    expect(bars.every((bar) => bar.columns === 1)).toBe(true);
  });

  it("puts two all-day installs for the same resource side by side", () => {
    const days = ["2026-12-07", "2026-12-08"];
    const bar = (key: string, day: string) => ({
      id: `${key}|${day}`,
      eventKey: key,
      day,
      kind: "job",
      label: key,
      href: `/operations/installs/${key}`,
      resourceIds: [lewis],
      start: null,
      end: null,
    });
    const bars = placeAllDay([
      bar("install:1", "2026-12-07"),
      bar("install:1", "2026-12-08"),
      bar("install:2", "2026-12-07"),
      bar("install:2", "2026-12-08"),
    ], days);
    expect(new Set(bars.map((item) => item.lane)).size).toBe(1);
    expect(bars.map((item) => item.columns)).toEqual([2, 2]);
  });

  it("opens the rest of a busy day from the month cell", () => {
    expect(monthChipWindow(3)).toEqual({ shown: 3, more: 0 });
    expect(monthChipWindow(6)).toEqual({ shown: 3, more: 3 });
  });

  it("remembers ticked resources and ticks a new one", () => {
    expect(readStoredSelection("nope")).toBeNull();
    expect(resolveSelection(null, ["a", "b"])).toEqual(["a", "b"]);
    const stored = { ticked: ["a"], known: ["a", "b"] };
    expect(resolveSelection(stored, ["a", "b", "c"])).toEqual(["a", "c"]);
    expect(readStoredSelection(JSON.stringify(stored))).toEqual(stored);
  });

  it("gives the demo crew distinct colours and initials", () => {
    const schedule = buildDemoSchedule("2026-12-07", "2026-12-13");
    const ids = [...schedule.engineers.map((person) => person.id), ...schedule.vans.map((van) => van.id)];
    const colours = [...assignResourceColours(ids).values()];
    expect(new Set(colours).size).toBe(ids.length);
    expect(initials("Lewis Beale")).toBe("LB");
    expect(initials("Christian")).toBe("CH");
    expect(initials("BV70 ZTG · VW Crafter")).toBe("BV");
    expect(initials("ML73 NBM · VW Transporter")).toBe("ML");
    const thursday = groupEvents(schedule.events.filter((event) => event.day === "2026-12-10").map((event) => ({
      resourceId: event.rowId,
      day: event.day,
      kind: event.kind,
      label: event.label,
      href: event.href,
      startsAt: event.startsAt,
      endsAt: event.endsAt,
      durationMinutes: event.durationMinutes,
      eventKey: event.eventKey,
    })));
    const training = thursday.find((event) => event.label.includes("Training Station"));
    expect(training?.resourceIds).toEqual([lewis, christian, DEMO_CRAFTER]);
    const vanOnly = applyResourceFilter([training!], new Set([DEMO_CRAFTER]));
    expect(vanOnly).toHaveLength(1);
    expect(vanOnly[0]?.resourceIds).toEqual([DEMO_CRAFTER]);
    expect(eventChipLabel(training!)).toBe("11:00 Service · Training Station");
  });

  it("widens the day to fit an early or late booking", () => {
    expect(gridBounds([{ start: 6 * 60 + 30, end: 8 * 60 }])).toMatchObject({ start: 6 * 60 });
    expect(gridBounds([{ start: 18 * 60, end: 20 * 60 + 15 }])).toMatchObject({ end: 21 * 60 });
  });

  it("splits a month into ranges the current read allows", () => {
    expect(dateSlices("2026-12-07", "2026-12-13", 21)).toEqual([{ from: "2026-12-07", to: "2026-12-13" }]);
    const month = dateSlices("2026-11-30", "2027-01-03", 21);
    expect(month).toEqual([
      { from: "2026-11-30", to: "2026-12-21" },
      { from: "2026-12-22", to: "2027-01-03" },
    ]);
    expect(month.every((slice) => Date.parse(slice.to) - Date.parse(slice.from) <= 21 * 86400000)).toBe(true);
  });

  it("reads London civil time", () => {
    expect(zonedDateIso(new Date("2026-12-10T23:30:00Z"), "Europe/London")).toBe("2026-12-10");
    expect(zonedDateIso(new Date("2026-12-10T23:30:00Z"), "Pacific/Auckland")).toBe("2026-12-11");
    expect(zonedMinutes(new Date("2026-12-10T11:15:00Z"), "Europe/London")).toBe(11 * 60 + 15);
  });
});
