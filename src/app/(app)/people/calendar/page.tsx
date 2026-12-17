import Link from "next/link";
import { Suspense } from "react";
import { connection } from "next/server";
import { endOfMonth, endOfWeek, format, startOfMonth, startOfWeek } from "date-fns";
import { CalendarEntryForm } from "@/components/calendar-entry-form";
import { PeopleCalendar } from "@/components/people/team-calendar";
import { PageHeader } from "@/components/pulse/page-header";
import { PageSkeleton } from "@/components/pulse/states";
import { loadBlackoutAccess } from "@/features/people/blackouts";
import { loadCompanyCalendar } from "@/features/people/calendar";
import { loadTeamGrid } from "@/features/people/team-grid";
import { canManageWorkspace } from "@/lib/access";
import { londonToday } from "@/lib/hr/checklists";
import { requireUser } from "@/lib/auth";
import { oneParam } from "@/lib/utils";

export const metadata = { title: "Calendar" };

function iso(date: Date) {
  return format(date, "yyyy-MM-dd");
}

export default function CalendarPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <CalendarBody searchParams={searchParams} />
    </Suspense>
  );
}

async function CalendarBody({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  await connection();
  const profile = await requireUser();
  const admin = canManageWorkspace(profile);
  const params = await searchParams;
  const requested = oneParam(params.view);
  const view = requested === "week" || requested === "team" ? requested : "month";
  const anchor = /^\d{4}-\d{2}-\d{2}$/.test(oneParam(params.on) ?? "") ? new Date(`${oneParam(params.on)}T12:00:00`) : new Date();
  const anchorIso = iso(anchor);
  const start = view === "week" ? startOfWeek(anchor, { weekStartsOn: 1 }) : startOfWeek(startOfMonth(anchor), { weekStartsOn: 1 });
  const end = view === "week" ? endOfWeek(anchor, { weekStartsOn: 1 }) : endOfWeek(endOfMonth(anchor), { weekStartsOn: 1 });
  const [calendar, team, canManage] = await Promise.all([
    view === "team" ? Promise.resolve(null) : loadCompanyCalendar(iso(start), iso(end)),
    view === "team" ? loadTeamGrid(anchorIso) : Promise.resolve(null),
    loadBlackoutAccess(),
  ]);
  const editing = calendar?.entries.find((row) => row.id === oneParam(params.edit));

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Pulse People"
        title="Calendar"
        actions={canManage ? <Link href="/people/settings#blackouts" className="hover-chip inline-flex h-11 items-center rounded-full border border-line px-4 text-sm font-semibold">Settings</Link> : null}
      />
      {calendar?.error ? <p role="alert" className="text-sm">{calendar.error}</p> : null}
      {team?.error ? <p role="alert" className="text-sm">{team.error}</p> : null}
      <PeopleCalendar
        view={view}
        anchor={anchorIso}
        today={londonToday()}
        items={calendar?.items ?? []}
        grid={team?.grid ?? { people: [], spans: [], bankHolidays: [], blackouts: [] }}
      >
        {admin && view !== "team" ? (
          <section className="rounded-3xl border border-line bg-card p-4">
            <h2 className="mb-3 text-xs font-semibold uppercase tracking-[0.18em] text-grey">{editing ? "Edit entry" : "Add entry"}</h2>
            <CalendarEntryForm people={calendar?.people ?? []} entry={editing ?? null} />
          </section>
        ) : null}
      </PeopleCalendar>
    </div>
  );
}
