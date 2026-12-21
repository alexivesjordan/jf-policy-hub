"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { Search } from "lucide-react";
import { installStatusLabel } from "@/lib/installs/status";
import { ukDateLabel } from "@/lib/installs/status-ui";
import { filterInstallList, sortInstallList, type InstallListRow, type InstallListSort, type InstallListView } from "@/lib/installs/ops-list";
import { emptyPanelClass, searchPillClass, tableHeadCellClass, tableHeadRowClass, tableScrollClass } from "@/components/pulse/list-chrome";

const VIEWS: { id: InstallListView; label: string }[] = [
  { id: "requested", label: "Requested" },
  { id: "upcoming", label: "Upcoming" },
  { id: "current", label: "Current" },
  { id: "previous", label: "Previous" },
];

const COLUMNS: { id: InstallListSort; label: string }[] = [
  { id: "customer", label: "Customer" },
  { id: "dates", label: "Dates" },
  { id: "length", label: "Length" },
  { id: "status", label: "Status" },
  { id: "installers", label: "Installers" },
  { id: "vehicle", label: "Vehicle" },
  { id: "rep", label: "Rep" },
];

export function InstallOpsList({ rows, today, initialView }: { rows: InstallListRow[]; today: string; initialView: InstallListView }) {
  const router = useRouter();
  const [view, setView] = useState<InstallListView>(initialView);
  const [query, setQuery] = useState("");
  const [sort, setSort] = useState<InstallListSort>("dates");
  const [direction, setDirection] = useState<"asc" | "desc">("asc");
  const visible = useMemo(() => sortInstallList(filterInstallList(rows, view, today, query), sort, direction), [rows, view, today, query, sort, direction]);

  function chooseSort(next: InstallListSort) {
    if (sort === next) setDirection((current) => current === "asc" ? "desc" : "asc");
    else {
      setSort(next);
      setDirection("asc");
    }
  }

  return (
    <div className="min-w-0 space-y-4 font-sans">
      <div className="flex flex-wrap items-center gap-3">
        <label className="relative min-w-56 flex-1">
          <span className="sr-only">Search</span>
          <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-grey" aria-hidden="true" />
          <input
            className={searchPillClass}
            value={query}
            placeholder="Search"
            aria-label="Filter"
            onChange={(event) => setQuery(event.target.value)}
          />
        </label>
        {VIEWS.map((item) => (
          <button
            key={item.id}
            type="button"
            className={`hover-chip inline-flex h-11 items-center rounded-full px-4 text-sm font-semibold ${view === item.id ? "bg-primary text-primary-foreground" : "border border-line bg-card"}`}
            aria-pressed={view === item.id}
            onClick={() => setView(item.id)}
          >
            {item.label}
          </button>
        ))}
        <p className="ml-auto text-sm text-grey">{visible.length} {visible.length === 1 ? "install" : "installs"}</p>
      </div>
      {visible.length === 0 ? <p className={emptyPanelClass}>No installs</p> : (
        <>
          <div className={`hidden md:block ${tableScrollClass}`}>
            <table className="w-full text-left text-sm">
              <thead>
                <tr className={tableHeadRowClass}>
                  {COLUMNS.map((column) => (
                    <th key={column.id} className={tableHeadCellClass} aria-sort={sort === column.id ? (direction === "asc" ? "ascending" : "descending") : "none"}>
                      <button type="button" className="hover-surface rounded-lg px-1 py-1" onClick={() => chooseSort(column.id)}>{column.label}</button>
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {visible.map((row) => (
                  <tr
                    key={row.id}
                    className="hover-row cursor-pointer border-b border-line last:border-b-0"
                    onClick={() => router.push(`/operations/installs/${row.id}`)}
                  >
                    <td className="px-4 py-4 font-semibold">{row.customerName}</td>
                    <td className="px-4 py-4">{row.startOn ? `${ukDateLabel(row.startOn)} – ${ukDateLabel(row.endOn)}` : "—"}</td>
                    <td className="px-4 py-4 tabular-nums">{row.lengthDays ?? "—"}</td>
                    <td className="px-4 py-4">
                      <span className="inline-flex rounded-full border border-line px-2.5 py-1 text-xs font-semibold">{installStatusLabel(row.status)}</span>
                    </td>
                    <td className="px-4 py-4">{row.installers.join(", ") || "—"}</td>
                    <td className="px-4 py-4">{row.vehicles.join(", ") || "—"}</td>
                    <td className="px-4 py-4">{row.repName || "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <ul className="space-y-3 md:hidden">
            {visible.map((row) => (
              <li key={row.id}>
                <button type="button" className="hover-card w-full rounded-3xl border border-line bg-card px-4 py-4 text-left" onClick={() => router.push(`/operations/installs/${row.id}`)}>
                  <span className="block font-semibold">{row.customerName}</span>
                  <span className="mt-1 block text-sm text-grey">{row.startOn ? `${ukDateLabel(row.startOn)} – ${ukDateLabel(row.endOn)}` : "—"} · {installStatusLabel(row.status)}</span>
                  <span className="mt-1 block text-sm text-grey">{[row.installers.join(", "), row.vehicles.join(", "), row.repName].filter(Boolean).join(" · ") || "—"}</span>
                </button>
              </li>
            ))}
          </ul>
        </>
      )}
    </div>
  );
}
