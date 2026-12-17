import { Suspense } from "react";
import { connection } from "next/server";
import { redirect } from "next/navigation";
import { BlackoutManager } from "@/components/people/blackout-manager";
import { PageHeader } from "@/components/pulse/page-header";
import { PageSkeleton } from "@/components/pulse/states";
import { canManageWorkspace } from "@/lib/access";
import { loadBlackoutAccess, loadBlackouts, loadDepartments } from "@/features/people/blackouts";
import { loadHrSettings } from "@/features/hr/queries";
import { requireUser } from "@/lib/auth";

export const metadata = { title: "HR settings" };

export default function HrSettingsPage() {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Settings />
    </Suspense>
  );
}

async function Settings() {
  await connection();
  const profile = await requireUser();
  const [admin, manage] = [canManageWorkspace(profile), await loadBlackoutAccess()];
  if (!admin && !manage) redirect("/people");
  const [settings, blackouts, departments] = await Promise.all([
    admin ? loadHrSettings() : Promise.resolve(null),
    loadBlackouts(),
    loadDepartments(),
  ]);
  return (
    <div className="space-y-6">
      <PageHeader eyebrow="Pulse People" title="Settings" />
      {settings ? (
        <dl className="grid gap-px overflow-hidden rounded-3xl border border-line bg-line text-sm sm:grid-cols-2">
          <Setting label="Leave year" value={settings.leaveYear} />
          <Setting label="Bank holidays" value={settings.bankHolidayRule === "inside" ? "Inside the allowance" : "On top of the allowance"} />
          <Setting label="Allowance" value={`${settings.allowance} days`} />
          <Setting label="Carry-over cap" value={`${settings.carryOver} days`} />
          <Setting label="Directors" value={settings.directors.join(", ") || "None yet"} />
          <Setting label="External partners" value={settings.partners.join(", ") || "None"} />
          <Setting label="Inbound email" value={settings.inbound ? "On" : "Off"} />
        </dl>
      ) : null}
      {manage ? <BlackoutManager blackouts={blackouts} departments={departments} /> : null}
    </div>
  );
}

function Setting({ label, value }: { label: string; value: string }) {
  return (
    <div className="bg-card px-5 py-4 sm:last:col-span-2">
      <dt className="text-xs font-semibold uppercase tracking-[0.18em] text-grey">{label}</dt>
      <dd className="mt-1 font-semibold">{value}</dd>
    </div>
  );
}
