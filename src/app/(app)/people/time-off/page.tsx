import { Suspense } from "react";
import { connection } from "next/server";
import { DecisionButtons } from "@/components/hr/decision-buttons";
import { LeaveRequestForm } from "@/components/hr/leave-request-form";
import { PageHeader } from "@/components/pulse/page-header";
import { PageSkeleton } from "@/components/pulse/states";
import { loadBlackouts } from "@/features/people/blackouts";
import { loadHrHome } from "@/features/hr/queries";
import { requireUser } from "@/lib/auth";
import { oneParam } from "@/lib/utils";

export const metadata = { title: "Time off" };

const DAY = /^\d{4}-\d{2}-\d{2}$/;

export default function TimeOffPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <TimeOff searchParams={searchParams} />
    </Suspense>
  );
}

async function TimeOff({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  await connection();
  await requireUser();
  const params = await searchParams;
  const start = oneParam(params.start) ?? "";
  const end = oneParam(params.end) ?? "";
  const [home, blackouts] = await Promise.all([loadHrHome(), loadBlackouts()]);
  return (
    <div className="space-y-6">
      <PageHeader eyebrow="Pulse People" title="Time off" />
      <div className="grid gap-6 lg:grid-cols-[minmax(0,22rem)_1fr]">
        <section className="rounded-3xl border border-line bg-card p-5">
          <h2 className="mb-4 text-xs font-semibold uppercase tracking-[0.18em] text-grey">Request</h2>
          <LeaveRequestForm
            department={home.department}
            blackouts={blackouts}
            initialStart={DAY.test(start) ? start : ""}
            initialEnd={DAY.test(end) ? end : ""}
          />
        </section>
        <div className="space-y-6">
          <section className="space-y-3">
            <h2 className="text-xs font-semibold uppercase tracking-[0.18em] text-grey">My requests</h2>
            {home.pending.length === 0 ? <p className="rounded-3xl border border-dashed border-line bg-card px-5 py-8 font-display text-xl">No requests waiting</p> : (
              <ul className="overflow-hidden rounded-3xl border border-line bg-card">
                {home.pending.map((item) => (
                  <li key={item.id} className="border-b border-line px-4 py-4 last:border-0">
                    <div className="flex min-h-11 items-center justify-between gap-3">
                      <span className="font-semibold">{item.label}</span>
                      <span className="inline-flex rounded-full border border-line px-2.5 py-1 text-xs font-semibold">{item.status}</span>
                    </div>
                    {item.warning ? <p role="status" className="mt-3 rounded-2xl border border-primary/40 bg-primary/10 px-3 py-2 text-sm font-semibold">{item.warning}</p> : null}
                  </li>
                ))}
              </ul>
            )}
          </section>
          {home.manager ? (
            <section className="space-y-3">
              <h2 className="text-xs font-semibold uppercase tracking-[0.18em] text-grey">Approvals</h2>
              {home.mfaRequired ? <p className="text-sm font-semibold">Turn on two-step sign-in to open this.</p> : null}
              {!home.mfaRequired && home.waiting.length === 0 ? <p className="rounded-3xl border border-dashed border-line bg-card px-5 py-8 font-display text-xl">No requests waiting</p> : null}
              {home.waiting.length > 0 ? (
                <ul className="overflow-hidden rounded-3xl border border-line bg-card">
                  {home.waiting.map((item) => (
                    <li key={item.id} className="flex flex-col gap-3 border-b border-line px-4 py-4 last:border-0">
                      <p className="font-semibold">{item.label}</p>
                      <DecisionButtons id={item.id} kind={item.kind} warning={item.warning} />
                    </li>
                  ))}
                </ul>
              ) : null}
            </section>
          ) : null}
        </div>
      </div>
    </div>
  );
}
