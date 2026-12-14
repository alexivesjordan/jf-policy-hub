import { Suspense } from "react";
import { connection } from "next/server";
import { UnavailabilityForm } from "@/components/calendar-forms";
import { PageHeader } from "@/components/pulse/page-header";
import { ResourceCalendar } from "@/components/pulse/resource-calendar";
import { PageSkeleton } from "@/components/pulse/states";
import { loadSchedule } from "@/features/operations/office-pulse";
import { requireOperationsUser } from "@/lib/auth";
import { monthGridDays, weekDays, zonedDateIso } from "@/lib/pulse/resource-calendar";
import { oneParam } from "@/lib/utils";

export const metadata = { title: "Schedule" };

const LONDON = "Europe/London";

export default function SchedulePage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Schedule searchParams={searchParams} />
    </Suspense>
  );
}

async function Schedule({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  await connection();
  const profile = await requireOperationsUser();
  const params = await searchParams;
  const requested = oneParam(params.on) ?? "";
  const today = zonedDateIso(new Date(), LONDON);
  const anchor = /^\d{4}-\d{2}-\d{2}$/.test(requested) ? requested : today;
  const view = oneParam(params.view) === "month" ? "month" : "week";
  const range = view === "month" ? monthGridDays(anchor) : weekDays(anchor, true);
  const schedule = await loadSchedule(range[0] ?? anchor, range[range.length - 1] ?? anchor);
  const resources = [
    ...schedule.engineers.map((person) => ({ id: person.id, name: person.name, group: "People" })),
    ...schedule.vans.map((van) => ({
      id: van.id,
      name: van.makeModel ? `${van.registration} · ${van.makeModel}` : van.registration,
      group: "Vehicles",
    })),
  ];

  return (
    <div className="space-y-6">
      <PageHeader eyebrow="Pulse Operations" title="Schedule" />
      {schedule.error ? <p className="text-sm">{schedule.error}</p> : null}
      <ResourceCalendar
        calendarId="ops-schedule"
        userId={profile.id}
        basePath="/operations/schedule"
        anchor={anchor}
        today={today}
        view={view}
        resources={resources}
        events={schedule.events.map((event) => ({
          resourceId: event.rowId,
          day: event.day,
          kind: event.kind,
          label: event.label,
          href: event.href,
          startsAt: event.startsAt,
          endsAt: event.endsAt,
          durationMinutes: event.durationMinutes,
          eventKey: event.eventKey,
          allDay: !event.startsAt,
        }))}
      />
      {schedule.engineers.length > 0 ? (
        <section className="rounded-3xl border border-line bg-card p-4">
          <h2 className="mb-3 text-sm font-semibold">Absence</h2>
          <UnavailabilityForm resources={schedule.engineers} />
        </section>
      ) : null}
    </div>
  );
}
