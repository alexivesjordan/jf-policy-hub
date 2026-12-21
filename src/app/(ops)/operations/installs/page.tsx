import { Suspense } from "react";
import { InstallOpsList } from "@/components/install-ops-list";
import { PageHeader } from "@/components/pulse/page-header";
import { PageSkeleton } from "@/components/pulse/states";
import { listOpsInstalls } from "@/features/sales/install-actions";
import { requireOperationsUser } from "@/lib/auth";
import type { InstallListRow, InstallListView } from "@/lib/installs/ops-list";
import { zonedDateIso } from "@/lib/pulse/resource-calendar";
import { oneParam } from "@/lib/utils";

export const metadata = { title: "Installs" };

const VIEWS = new Set<InstallListView>(["requested", "upcoming", "current", "previous"]);

export default function OperationsInstallsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <OpsInstalls searchParams={searchParams} />
    </Suspense>
  );
}

async function OpsInstalls({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  await requireOperationsUser();
  const params = await searchParams;
  const requested = oneParam(params.view) ?? "requested";
  const view = VIEWS.has(requested as InstallListView) ? requested as InstallListView : "requested";
  const listed = await listOpsInstalls();
  const rows = (listed.installs ?? []).flatMap(asRow);
  return (
    <div className="space-y-6">
      <PageHeader eyebrow="Pulse Operations" title="Installs" />
      {listed.ok ? null : <p className="text-sm">{listed.message}</p>}
      <InstallOpsList rows={rows} today={zonedDateIso(new Date(), "Europe/London")} initialView={view} />
    </div>
  );
}

function asRow(row: Record<string, unknown>): InstallListRow[] {
  const id = String(row.id ?? "");
  if (!id) return [];
  return [{
    id,
    customerName: String(row.customerName ?? "Customer"),
    orderNumber: String(row.orderNumber ?? ""),
    startOn: String(row.startOn ?? "").slice(0, 10),
    endOn: String(row.endOn ?? "").slice(0, 10),
    lengthDays: typeof row.lengthDays === "number" ? row.lengthDays : Number(row.lengthDays) || null,
    status: String(row.status ?? ""),
    installers: textList(row.installers),
    vehicles: textList(row.vehicles),
    repName: String(row.repName ?? ""),
  }];
}

function textList(value: unknown) {
  if (!Array.isArray(value)) return [];
  return value.map((item) => String(item)).filter(Boolean);
}
