"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { installStatusLabel } from "@/lib/installs/status";
import { ukDateLabel } from "@/lib/installs/status-ui";
import { filterInstallList, sortInstallList, type InstallListRow, type InstallListSort, type InstallListView } from "@/lib/installs/ops-list";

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
    <div className="space-y-4 font-sans">
      <div className="flex flex-wrap items-center gap-2">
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
        <input
          className="hover-card ml-auto h-11 min-w-48 rounded-2xl border border-line bg-field px-3 text-sm"
          value={query}
          placeholder="Filter"
          aria-label="Filter"
          onChange={(event) => setQuery(event.target.value)}
        />
      </div>
      {visible.length === 0 ? <p className="text-sm">No installs.</p> : (
        <div className="overflow-x-auto rounded-3xl border border-line bg-card">
          <table className="w-full min-w-[64rem] text-left text-sm">
            <thead>
              <tr className="border-b border-line">
                {COLUMNS.map((column) => (
                  <th key={column.id} className="px-3 py-3 font-semibold" aria-sort={sort === column.id ? (direction === "asc" ? "ascending" : "descending") : "none"}>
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
                  <td className="px-3 py-3 font-semibold">{row.customerName}</td>
                  <td className="px-3 py-3">{row.startOn ? `${ukDateLabel(row.startOn)} – ${ukDateLabel(row.endOn)}` : "—"}</td>
                  <td className="px-3 py-3 tabular-nums">{row.lengthDays ?? "—"}</td>
                  <td className="px-3 py-3">{installStatusLabel(row.status)}</td>
                  <td className="px-3 py-3">{row.installers.join(", ") || "—"}</td>
                  <td className="px-3 py-3">{row.vehicles.join(", ") || "—"}</td>
                  <td className="px-3 py-3">{row.repName || "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
