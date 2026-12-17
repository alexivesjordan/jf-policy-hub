import Link from "next/link";
import { Suspense } from "react";
import { connection } from "next/server";
import { AllowanceRing } from "@/components/hr/allowance-ring";
import { PageHeader } from "@/components/pulse/page-header";
import { PageSkeleton } from "@/components/pulse/states";
import { TextLink } from "@/components/pulse/ui";
import { loadHrHome } from "@/features/hr/queries";
import { formatLondonDate, kindLabel } from "@/lib/hr/checklists";
import { requireUser } from "@/lib/auth";

export const metadata = { title: "My HR" };

export default function PeoplePage() {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Home />
    </Suspense>
  );
}

async function Home() {
  await connection();
  await requireUser();
  const home = await loadHrHome();
  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Pulse People"
        title="My HR"
        actions={
          <>
            <TextLink href="/people/time-off">Request time off</TextLink>
            <TextLink href="/people/sickness/new" variant="secondary">Report sickness</TextLink>
            <TextLink href="/people/me" variant="secondary">My record</TextLink>
          </>
        }
      />
      <section className="rounded-3xl border border-line bg-card p-5">
        <AllowanceRing {...home.allowance} />
      </section>
      <RecordCard title="My requests" empty="No requests waiting" rows={home.pending.map((item) => ({ id: item.id, href: item.href, primary: item.label, meta: item.status }))} />
      {home.checklistScope === "mfa" ? <p className="text-sm font-semibold">Turn on two-step sign-in to open this.</p> : null}
      {home.checklistScope === "all" || home.checklistScope === "reports" ? (
        <RecordCard
          title="Joiners & leavers"
          empty="No open checklists"
          rows={home.checklists.map((item) => ({
            id: item.id,
            href: `/people/team/${item.employeeId}?tab=checklist`,
            primary: item.name,
            meta: `${kindLabel(item.kind)} · ${item.openItems} open · ${formatLondonDate(item.dueOn)}`,
          }))}
        />
      ) : null}
      {home.manager ? (
        <section className="space-y-3">
          <h2 className="text-xs font-semibold uppercase tracking-[0.18em] text-grey">Waiting for you</h2>
          {home.mfaRequired ? <p className="text-sm font-semibold">Turn on two-step sign-in to open this.</p> : null}
          {!home.mfaRequired ? (
            <RecordCard title="" empty="No requests waiting" rows={home.waiting.map((item) => ({ id: item.id, href: item.href, primary: item.label, meta: item.kind === "leave" ? "Leave" : "Change" }))} />
          ) : null}
        </section>
      ) : null}
    </div>
  );
}

function RecordCard({
  title,
  empty,
  rows,
}: {
  title: string;
  empty: string;
  rows: { id: string; href: string; primary: string; meta: string }[];
}) {
  return (
    <section className="space-y-3">
      {title ? <h2 className="text-xs font-semibold uppercase tracking-[0.18em] text-grey">{title}</h2> : null}
      {rows.length === 0 ? <p className="rounded-3xl border border-dashed border-line bg-card px-5 py-8 font-display text-xl">{empty}</p> : (
        <ul className="overflow-hidden rounded-3xl border border-line bg-card">
          {rows.map((row) => (
            <li key={row.id} className="border-b border-line last:border-0">
              <Link href={row.href} className="hover-row flex min-h-14 items-center justify-between gap-3 px-4 py-4">
                <span className="font-semibold">{row.primary}</span>
                <span className="inline-flex rounded-full border border-line px-2.5 py-1 text-xs font-semibold">{row.meta}</span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
