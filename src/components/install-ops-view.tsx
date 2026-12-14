import { InstallCrewEditor } from "@/components/install-crew-editor";
import { InstallSalesView } from "@/components/install-sales-view";
import { InstallOpsControls } from "@/components/install-ops-controls";
import { InstallWorkTasks } from "@/components/install-work-tasks";
import type { InstallWorkTask } from "@/features/sales/install-actions";
import { projectInstall, type InstallRecord } from "@/lib/pulse/install-booking";

export function InstallOpsView({
  install,
  proposalUrl,
  canEdit,
  tasks,
  installers,
  vansChoices,
}: {
  install: InstallRecord;
  proposalUrl?: string | null;
  canEdit: boolean;
  tasks: InstallWorkTask[];
  installers: { id: string; name: string }[];
  vansChoices: { id: string; name: string }[];
}) {
  const row = projectInstall(install, "ops");
  const lines = Array.isArray(row.lines) ? row.lines : [];
  const resources = Array.isArray(row.resources) ? row.resources : [];
  const selected = resources.flatMap((resource) => {
    if (resource && typeof resource === "object" && "id" in resource) return [String((resource as { id?: unknown }).id ?? "")];
    return [];
  }).filter(Boolean);
  const hq = row.hqBuild && typeof row.hqBuild === "object" ? row.hqBuild as { personHours?: number; lines?: { productName?: string; qty?: number; minutes?: number; crew?: number }[] } : null;
  const site = row.siteInstall && typeof row.siteInstall === "object" ? row.siteInstall as { days?: number; nights?: number; onSiteHours?: number } : null;
  const vans = row.vans && typeof row.vans === "object" ? row.vans as { size?: string; count?: number } : null;
  return (
    <div className="space-y-6">
      <InstallSalesView install={install} proposalUrl={proposalUrl} />
      <InstallOpsControls
        installId={String(row.id ?? "")}
        status={String(row.status ?? "requested")}
        startOn={String(row.startOn ?? "")}
        endOn={String(row.endOn ?? "")}
        canEdit={canEdit}
      />
      <InstallCrewEditor installId={String(row.id ?? "")} installers={installers} vans={vansChoices} selected={selected} canEdit={canEdit} />
      <InstallWorkTasks installId={String(row.id ?? "")} tasks={tasks} />
      <section className="rounded-3xl border border-line bg-card px-6 py-5 text-sm">
        <h2 className="font-display text-2xl">Build</h2>
        <p className="mt-2">Crew {String(row.crew ?? "—")}. Vans {vans?.count ?? "—"} {vans?.size === "crafter" ? "Crafter" : "small"}.</p>
        <p className="mt-1">HQ build {hq?.personHours ?? 0} person-hours. Site {site?.days ?? "—"} day(s), {site?.onSiteHours ?? "—"} hours on site.</p>
        <p className="mt-1 text-grey">Cin7 sale {String(row.cin7SaleId ?? "—")} · customer {String(row.cin7CustomerId ?? "—")}</p>
        {resources.length > 0 ? (
          <ul className="mt-3 list-disc pl-5">
            {resources.map((resource, index) => <li key={index}>{resourceLabel(resource)}</li>)}
          </ul>
        ) : null}
      </section>
      {lines.length > 0 ? (
        <section className="rounded-3xl border border-line bg-card px-6 py-5 text-sm">
          <h2 className="font-display text-2xl">Products</h2>
          <ul className="mt-3 space-y-1">
            {lines.map((line, index) => <li key={index}>{lineLabel(line)}</li>)}
          </ul>
        </section>
      ) : null}
    </div>
  );
}

function resourceLabel(resource: unknown) {
  if (resource && typeof resource === "object" && "name" in resource) return String((resource as { name?: unknown }).name ?? "Resource");
  return String(resource ?? "Resource");
}

function lineLabel(line: unknown) {
  if (!line || typeof line !== "object") return String(line ?? "");
  const row = line as { qty?: unknown; description?: unknown; sku?: unknown };
  return `${row.qty ?? "—"}× ${row.description ?? row.sku ?? "Product"}`;
}

