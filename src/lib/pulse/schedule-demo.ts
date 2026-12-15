import { formatIso, parseIsoDate } from "@/lib/pulse/resource-calendar";

export const DEMO_LEWIS = "f3000000-0000-4000-8000-000000000001";
export const DEMO_CHRISTIAN = "f3000000-0000-4000-8000-000000000002";
export const DEMO_BEN = "f3000000-0000-4000-8000-000000000003";
export const DEMO_PETER = "f3000000-0000-4000-8000-000000000004";
export const DEMO_CRAFTER = "van-bv70";
export const DEMO_TRANSPORTER = "van-ml73";

const INSTALL = "11111111-1111-4111-8111-1111111111a1";
const VISIT = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1";

type DemoEvent = {
  rowKind: "engineer" | "van";
  rowId: string;
  day: string;
  kind: string;
  label: string;
  href: string | null;
  startsAt: string | null;
  endsAt: string | null;
  durationMinutes: number | null;
  eventKey: string;
};

const PEOPLE = [
  { id: DEMO_BEN, name: "Ben" },
  { id: DEMO_CHRISTIAN, name: "Christian" },
  { id: DEMO_LEWIS, name: "Lewis Beale" },
  { id: DEMO_PETER, name: "Peter Stirling" },
];

const CUSTOMERS = ["Riverside Gym", "Harbour Fitness", "Training Station", "Gymequipment.co.uk", "Anytime Fitness Basildon", "Quay Leisure"];

function service(
  day: string,
  resourceId: string,
  start: string,
  end: string,
  duration: number,
  customer: string,
  visitId: string,
  rowKind: "engineer" | "van" = "engineer",
): DemoEvent {
  return {
    rowKind,
    rowId: resourceId,
    day,
    kind: "service",
    label: `Service ${start} · ${customer}`,
    href: `/service/visits/${visitId}`,
    startsAt: start,
    endsAt: end,
    durationMinutes: duration,
    eventKey: `visit:${visitId}`,
  };
}

function scripted(): DemoEvent[] {
  return [
    service("2026-12-07", DEMO_LEWIS, "09:00", "10:30", 90, "Riverside Gym", VISIT),
    service("2026-12-07", DEMO_CHRISTIAN, "14:00", "15:30", 90, "Harbour Fitness", "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa2"),
    {
      rowKind: "engineer",
      rowId: DEMO_BEN,
      day: "2026-12-07",
      kind: "job",
      label: "SO-1044",
      href: "/operations/installs/11111111-1111-4111-8111-1111111111e5",
      startsAt: null,
      endsAt: null,
      durationMinutes: null,
      eventKey: "install:11111111-1111-4111-8111-1111111111e5",
    },
    {
      rowKind: "engineer",
      rowId: DEMO_BEN,
      day: "2026-12-08",
      kind: "job",
      label: "SO-1044",
      href: "/operations/installs/11111111-1111-4111-8111-1111111111e5",
      startsAt: null,
      endsAt: null,
      durationMinutes: null,
      eventKey: "install:11111111-1111-4111-8111-1111111111e5",
    },
    {
      rowKind: "engineer",
      rowId: DEMO_BEN,
      day: "2026-12-07",
      kind: "job",
      label: "EXAMPLE-00490",
      href: `/operations/installs/${INSTALL}`,
      startsAt: null,
      endsAt: null,
      durationMinutes: null,
      eventKey: `install:${INSTALL}`,
    },
    {
      rowKind: "van",
      rowId: DEMO_CRAFTER,
      day: "2026-12-07",
      kind: "booking",
      label: "EXAMPLE-00490",
      href: `/operations/installs/${INSTALL}`,
      startsAt: null,
      endsAt: null,
      durationMinutes: null,
      eventKey: `install:${INSTALL}`,
    },
    service("2026-12-08", DEMO_LEWIS, "11:00", "12:30", 90, "Training Station", "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa3"),
    service("2026-12-08", DEMO_CHRISTIAN, "11:00", "12:30", 90, "Training Station", "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa3"),
    service("2026-12-08", DEMO_CRAFTER, "11:00", "12:30", 90, "Training Station", "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa3", "van"),
    service("2026-12-08", DEMO_PETER, "08:30", "10:00", 90, "Quay Leisure", "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa4"),
    {
      rowKind: "engineer",
      rowId: DEMO_BEN,
      day: "2026-12-08",
      kind: "job",
      label: "SO-1002",
      href: "/operations/installs/11111111-1111-4111-8111-1111111111b2",
      startsAt: null,
      endsAt: null,
      durationMinutes: null,
      eventKey: "install:11111111-1111-4111-8111-1111111111b2",
    },
    {
      rowKind: "van",
      rowId: DEMO_TRANSPORTER,
      day: "2026-12-08",
      kind: "booking",
      label: "SO-1002",
      href: "/operations/installs/11111111-1111-4111-8111-1111111111b2",
      startsAt: null,
      endsAt: null,
      durationMinutes: null,
      eventKey: "install:11111111-1111-4111-8111-1111111111b2",
    },
    {
      rowKind: "engineer",
      rowId: DEMO_BEN,
      day: "2026-12-09",
      kind: "absence",
      label: "sickness",
      href: null,
      startsAt: null,
      endsAt: null,
      durationMinutes: null,
      eventKey: "away:ben-2026-12-09",
    },
    service("2026-12-09", DEMO_CHRISTIAN, "10:00", "11:00", 60, "Site survey", "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa5"),
    service("2026-12-09", DEMO_LEWIS, "13:00", "15:00", 120, "Gymequipment.co.uk", "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa6"),
    service("2026-12-09", DEMO_PETER, "13:30", "15:00", 90, "Northside Fitness", "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa7"),
    service("2026-12-10", DEMO_PETER, "09:00", "10:30", 90, "Peterborough Gym", "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa8"),
    service("2026-12-10", DEMO_LEWIS, "11:00", "12:30", 90, "Training Station", "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa9"),
    service("2026-12-10", DEMO_CHRISTIAN, "11:00", "12:30", 90, "Training Station", "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa9"),
    service("2026-12-10", DEMO_CRAFTER, "11:00", "12:30", 90, "Training Station", "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa9", "van"),
    service("2026-12-10", DEMO_BEN, "11:30", "13:00", 90, "Coachcube", "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaa10"),
    service("2026-12-10", DEMO_LEWIS, "13:00", "14:30", 90, "Gymequipment.co.uk", "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaa11"),
    service("2026-12-10", DEMO_CHRISTIAN, "13:00", "14:30", 90, "Gymequipment.co.uk", "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaa11"),
    service("2026-12-10", DEMO_LEWIS, "16:00", "17:30", 90, "Anytime Fitness Basildon", "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaa12"),
    service("2026-12-10", DEMO_CHRISTIAN, "16:00", "17:30", 90, "Anytime Fitness Basildon", "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaa12"),
    {
      rowKind: "van",
      rowId: DEMO_CRAFTER,
      day: "2026-12-10",
      kind: "booking",
      label: "EXAMPLE-00490",
      href: `/operations/installs/${INSTALL}`,
      startsAt: null,
      endsAt: null,
      durationMinutes: null,
      eventKey: `install:${INSTALL}`,
    },
    {
      rowKind: "engineer",
      rowId: DEMO_PETER,
      day: "2026-12-11",
      kind: "absence",
      label: "leave",
      href: "/people/calendar",
      startsAt: null,
      endsAt: null,
      durationMinutes: null,
      eventKey: "leave:peter-2026-12-11",
    },
    service("2026-12-11", DEMO_BEN, "08:30", "10:00", 90, "King's Lynn Gym", "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaa13"),
    service("2026-12-11", DEMO_LEWIS, "15:00", "16:30", 90, "Basildon follow-up", "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaa14"),
    {
      rowKind: "engineer",
      rowId: DEMO_CHRISTIAN,
      day: "2026-12-11",
      kind: "job",
      label: "SO-1011",
      href: "/operations/installs/11111111-1111-4111-8111-1111111111c3",
      startsAt: null,
      endsAt: null,
      durationMinutes: null,
      eventKey: "install:11111111-1111-4111-8111-1111111111c3",
    },
    {
      rowKind: "van",
      rowId: DEMO_TRANSPORTER,
      day: "2026-12-11",
      kind: "booking",
      label: "SO-1011",
      href: "/operations/installs/11111111-1111-4111-8111-1111111111c3",
      startsAt: null,
      endsAt: null,
      durationMinutes: null,
      eventKey: "install:11111111-1111-4111-8111-1111111111c3",
    },
    service("2026-12-12", DEMO_CHRISTIAN, "10:00", "11:30", 90, "Weekend call-out", "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaa15"),
    service("2026-12-01", DEMO_LEWIS, "09:00", "10:30", 90, "Riverside Gym", "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaa16"),
    service("2026-12-01", DEMO_CHRISTIAN, "13:00", "14:30", 90, "Harbour Fitness", "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaa17"),
    service("2026-12-03", DEMO_PETER, "11:00", "12:30", 90, "Training Station", "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaa18"),
    service("2026-12-03", DEMO_LEWIS, "15:00", "16:30", 90, "Gymequipment.co.uk", "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaa19"),
    service("2026-12-03", DEMO_CHRISTIAN, "15:00", "16:30", 90, "Gymequipment.co.uk", "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaa19"),
    service("2026-12-14", DEMO_LEWIS, "08:30", "12:00", 210, "Install briefing", "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaa20"),
    service("2026-12-14", DEMO_BEN, "08:30", "12:00", 210, "Install briefing", "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaa20"),
    service("2026-12-15", DEMO_LEWIS, "08:30", "12:00", 210, "Install briefing", "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaa21"),
    service("2026-12-16", DEMO_CHRISTIAN, "10:00", "11:30", 90, "Anytime Fitness Basildon", "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaa22"),
    {
      rowKind: "engineer",
      rowId: DEMO_PETER,
      day: "2026-12-18",
      kind: "absence",
      label: "leave",
      href: "/people/calendar",
      startsAt: null,
      endsAt: null,
      durationMinutes: null,
      eventKey: "leave:peter-2026-12-18",
    },
    service("2026-12-22", DEMO_BEN, "09:00", "10:30", 90, "Quay Leisure", "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaa23"),
  ];
}

function filler(day: string, index: number): DemoEvent {
  const person = PEOPLE[index % PEOPLE.length];
  const customer = CUSTOMERS[index % CUSTOMERS.length];
  const hour = 8 + (index % 5);
  const start = `${String(hour).padStart(2, "0")}:00`;
  const end = `${String(hour + 1).padStart(2, "0")}:00`;
  return service(day, person.id, start, end, 60, customer, `demo-${day}`);
}

function eachDay(from: string, to: string) {
  const days: string[] = [];
  const cursor = parseIsoDate(from);
  const end = parseIsoDate(to);
  while (cursor <= end && days.length < 50) {
    days.push(formatIso(cursor));
    cursor.setDate(cursor.getDate() + 1);
  }
  return days;
}

export function buildDemoSchedule(from: string, to: string) {
  const start = from.slice(0, 10);
  const end = to.slice(0, 10);
  const booked = new Set<string>();
  const events: DemoEvent[] = [];
  for (const event of scripted()) {
    if (event.day >= start && event.day <= end) {
      events.push(event);
      booked.add(event.day);
    }
  }
  let index = 0;
  for (const day of eachDay(start, end)) {
    const date = parseIsoDate(day);
    const weekday = date.getDay();
    if (weekday === 0 || weekday === 6 || booked.has(day)) continue;
    events.push(filler(day, index));
    index += 1;
  }
  return {
    engineers: PEOPLE.map((person) => ({ id: person.id, name: person.name, profileId: null })),
    vans: [
      { id: DEMO_CRAFTER, registration: "BV70 ZTG", makeModel: "VW Crafter" },
      { id: DEMO_TRANSPORTER, registration: "ML73 NBM", makeModel: "VW Transporter" },
    ],
    events,
  };
}
