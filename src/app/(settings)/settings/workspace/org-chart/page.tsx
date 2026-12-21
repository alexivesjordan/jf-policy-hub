import { Suspense } from "react";
import Link from "next/link";
import { PageHeader } from "@/components/pulse/page-header";
import { denyWorkspace, requireWorkspaceAdmin } from "@/lib/auth";
import { positionRows, seatLabel, type OrgPerson, type OrgPosition } from "@/lib/org-chart";
import { createClient } from "@/lib/supabase/server";
import { cn, oneParam } from "@/lib/utils";

export const metadata = { title: "Org chart" };

const TABS = ["Chart", "List", "Positions"] as const;

export default function OrgChartPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  return (
    <Suspense fallback={null}>
      <OrgChartBody searchParams={searchParams} />
    </Suspense>
  );
}

async function OrgChartBody({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  await requireWorkspaceAdmin();
  const params = await searchParams;
  const tab = TABS.includes(oneParam(params.tab) as (typeof TABS)[number]) ? (oneParam(params.tab) as (typeof TABS)[number]) : "Chart";
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("org_chart");
  if (error) {
    denyWorkspace(error);
    throw new Error(error.message);
  }
  const chart = (data ?? {}) as { positions?: OrgPosition[]; people?: OrgPerson[] };
  const positions = chart.positions ?? [];
  const people = chart.people ?? [];
  const unassigned = people.filter((person) => !person.position_id);

  return (
    <div className="space-y-6">
      <PageHeader eyebrow="Pulse Settings" title="Org chart" />
      <nav className="flex flex-wrap gap-2" aria-label="Org chart">
        {TABS.map((item) => (
          <Link
            key={item}
            href={item === "Chart" ? "/settings/workspace/org-chart" : `/settings/workspace/org-chart?tab=${item}`}
            aria-current={tab === item ? "page" : undefined}
            className={cn(
              "hover-chip inline-flex min-h-11 items-center rounded-full px-4 text-sm font-semibold outline-none focus-visible:ring-3 focus-visible:ring-ring/50",
              tab === item ? "bg-red text-white" : "border border-line text-ink",
            )}
          >
            {item}
          </Link>
        ))}
      </nav>
      {tab === "Chart" ? (
        <ul className="space-y-2">
          {unassigned.length > 0 ? (
            <li className="rounded-3xl border border-line bg-card px-4 py-4">
              <p className="text-sm font-semibold">Unassigned</p>
              <p className="text-sm text-grey">{unassigned.map((person) => person.name).join(", ")}</p>
            </li>
          ) : null}
          {positionRows(positions).map(({ position, depth }) => (
            <li key={position.id} className="rounded-3xl border border-line bg-card px-4 py-4" style={{ marginLeft: depth * 16 }}>
              <p className="font-semibold">{position.title}</p>
              <p className="text-sm text-grey">{seatLabel(position.holders)}</p>
            </li>
          ))}
        </ul>
      ) : null}
      {tab === "List" ? (
        <div className="overflow-x-auto rounded-3xl border border-line bg-card">
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="border-b border-line text-xs text-grey">
                <th className="px-4 py-3 font-medium">Name</th>
                <th className="px-4 py-3 font-medium">Company</th>
                <th className="px-4 py-3 font-medium">Manager</th>
                <th className="px-4 py-3 font-medium">Lead</th>
              </tr>
            </thead>
            <tbody>
              {people.map((person) => (
                <tr key={person.id} className="hover-row border-b border-line last:border-0">
                  <td className="px-4 py-4 font-semibold">{person.name}{person.director ? " · Director" : ""}</td>
                  <td className="px-4 py-4">{person.company ?? "—"}</td>
                  <td className="px-4 py-4">{person.manager ?? "—"}</td>
                  <td className="px-4 py-4">{person.lead ?? "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : null}
      {tab === "Positions" ? (
        <ul className="space-y-2">
          {positions.map((position) => (
            <li key={position.id} className="flex min-h-11 items-center justify-between gap-3 rounded-3xl border border-line bg-card px-4 py-4">
              <span className="font-semibold">{position.title}</span>
              <span className="text-sm text-grey">{seatLabel(position.holders)}</span>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}
