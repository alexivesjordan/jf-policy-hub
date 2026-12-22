import Link from "next/link";
import { restoreArchivedInstall } from "@/features/sales/install-actions";
import { emptyPanelClass, searchPillClass } from "@/components/pulse/list-chrome";
import { Button } from "@/components/pulse/ui";
import { ukDate } from "@/components/install-sales-view";

export function InstallArchiveList({
  basePath,
  query,
  rows,
  problem,
}: {
  basePath: "/sales/installs" | "/operations/installs";
  query: string;
  rows: { id: string; orderNumber: string; customerName: string; startOn: string; archivedAt: string }[];
  problem: string | null;
}) {
  return (
    <div className="min-w-0 space-y-4">
      <p className="text-sm"><Link className="hover-link font-semibold underline" href={basePath}>Back to installs</Link></p>
      {problem ? <p className="text-sm">{problem}</p> : null}
      <form className="flex flex-wrap items-center gap-3" action={`${basePath}/archive`}>
        <label className="relative min-w-56 flex-1">
          <span className="sr-only">Search archived installs</span>
          <input name="q" defaultValue={query} placeholder="Search" aria-label="Search archived installs" className={`${searchPillClass} pl-4`} />
        </label>
        <Button type="submit" variant="secondary">Search</Button>
        <p className="ml-auto text-sm text-grey">{rows.length} {rows.length === 1 ? "install" : "installs"}</p>
      </form>
      {rows.length === 0 ? <p className={emptyPanelClass}>No archived installs</p> : (
        <ul className="overflow-hidden rounded-3xl border border-line bg-card">
          {rows.map((row) => (
            <li key={row.id} className="flex flex-wrap items-center justify-between gap-3 border-b border-line px-4 py-4 last:border-0">
              <div>
                <p className="font-semibold">{row.customerName}</p>
                <p className="text-sm text-grey">{row.orderNumber} · {ukDate(row.startOn)}</p>
              </div>
              <form action={restoreArchivedInstall}>
                <input type="hidden" name="id" value={row.id} />
                <Button type="submit" variant="secondary">Restore</Button>
              </form>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
