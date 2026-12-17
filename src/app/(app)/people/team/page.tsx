import { Suspense } from "react";
import { connection } from "next/server";
import { DecisionButtons } from "@/components/hr/decision-buttons";
import { Directory } from "@/components/people/directory";
import { PageHeader } from "@/components/pulse/page-header";
import { PageSkeleton } from "@/components/pulse/states";
import { TextLink } from "@/components/pulse/ui";
import { loadHrHome, loadTeam } from "@/features/hr/queries";
import { requireUser } from "@/lib/auth";

export const metadata = { title: "Team" };

export default function TeamPage() {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Team />
    </Suspense>
  );
}

async function Team() {
  await connection();
  await requireUser();
  const [people, home] = await Promise.all([loadTeam(), loadHrHome()]);
  if (home.mfaRequired) {
    return (
      <div className="space-y-4">
        <PageHeader eyebrow="Pulse People" title="Team" />
        <p className="text-sm font-semibold">Turn on two-step sign-in to open this.</p>
      </div>
    );
  }
  return (
    <div className="space-y-8">
      <PageHeader
        eyebrow="Pulse People"
        title="Team"
        actions={home.checklistScope === "all" ? <TextLink href="/people/team/new">Add a joiner</TextLink> : null}
      />
      <Directory
        noun="people"
        singular="person"
        empty="No one on your team"
        rows={people.map((person) => ({
          id: person.id,
          href: `/people/team/${person.id}`,
          cells: [
            { label: "Person", value: person.name },
            { label: "Role", value: person.role },
            { label: "Status", value: person.status, badge: true },
          ],
        }))}
      />
      <section className="space-y-3">
        <h2 className="text-xs font-semibold uppercase tracking-[0.18em] text-grey">Approvals</h2>
        {home.waiting.length === 0 ? <p className="rounded-3xl border border-dashed border-line bg-card px-5 py-8 font-display text-xl">No requests waiting</p> : (
          <ul className="overflow-hidden rounded-3xl border border-line bg-card">
            {home.waiting.map((item) => (
              <li key={item.id} className="flex flex-col gap-3 border-b border-line px-4 py-4 last:border-0">
                <p className="font-semibold">{item.label}</p>
                <DecisionButtons id={item.id} kind={item.kind} warning={item.warning} />
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
