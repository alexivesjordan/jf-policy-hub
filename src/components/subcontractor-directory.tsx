"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { Badge } from "@/components/pulse/ui";
import { emptyPanelClass, ListCount, ListToolbar, PageSizeSelect, SearchPill, tableHeadCellClass, tableHeadRowClass, tableScrollClass } from "@/components/pulse/list-chrome";

const STATUS: Record<string, string> = { active: "Active", preferred: "Preferred", on_hold: "On hold", inactive: "Inactive" };

export type SubcontractorDirectoryRow = {
  id: string;
  name: string;
  status: string;
  contactName: string;
  emails: string[];
  phone: string;
  regions: string[];
  jobTypes: string[];
  covered: boolean;
  emailCheck: boolean;
};

export function SubcontractorDirectory({ rows }: { rows: SubcontractorDirectoryRow[] }) {
  const [query, setQuery] = useState("");
  const [size, setSize] = useState(20);
  const filtered = useMemo(() => {
    const needle = query.trim().toLowerCase();
    if (!needle) return rows;
    return rows.filter((row) => [row.name, row.contactName, row.emails.join(" "), row.phone, row.regions.join(" "), row.jobTypes.join(" "), STATUS[row.status] ?? row.status].join(" ").toLowerCase().includes(needle));
  }, [query, rows]);
  const visible = filtered.slice(0, size);

  return (
    <div className="space-y-4">
      <ListToolbar>
        <SearchPill value={query} placeholder="Search" aria-label="Search" onChange={(event) => setQuery(event.target.value)} />
        <ListCount count={filtered.length} noun="subcontractors" singular="subcontractor" />
        <PageSizeSelect value={size} onChange={setSize} />
      </ListToolbar>
      {visible.length === 0 ? <p className={emptyPanelClass}>No subcontractors</p> : (
        <>
          <div className={`hidden md:block ${tableScrollClass}`}>
            <table className="w-full text-left text-sm">
              <thead>
                <tr className={tableHeadRowClass}>
                  <th className={tableHeadCellClass}>Name</th>
                  <th className={tableHeadCellClass}>Status</th>
                  <th className={tableHeadCellClass}>Contact</th>
                  <th className={tableHeadCellClass}>Area</th>
                  <th className={tableHeadCellClass}>Insurance</th>
                </tr>
              </thead>
              <tbody>
                {visible.map((row) => (
                  <tr key={row.id} className="hover-row border-b border-line last:border-0">
                    <td className="px-4 py-4">
                      <Link href={`/operations/subcontractors/${row.id}`} className="font-semibold">{row.name}</Link>
                    </td>
                    <td className="px-4 py-4">
                      <Badge tone={row.status === "on_hold" ? "pending" : "neutral"}>{STATUS[row.status] ?? row.status}</Badge>
                    </td>
                    <td className="px-4 py-4 text-grey">{[row.contactName, row.emails.join(", "), row.phone].filter(Boolean).join(" · ") || "—"}</td>
                    <td className="px-4 py-4 text-grey">{row.regions.join(", ") || "No area limit"}</td>
                    <td className="px-4 py-4">
                      <span className="flex flex-wrap gap-2">
                        {row.covered ? <Badge tone="good">Insurance in date</Badge> : <Badge tone="bad">No in-date insurance</Badge>}
                        {row.emailCheck ? <Badge tone="pending">Check email</Badge> : null}
                      </span>
                      {!row.covered ? <span className="mt-2 block text-sm font-semibold">Cannot be selected or emailed until insurance is in date.</span> : null}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <ul className="space-y-3 md:hidden">
            {visible.map((row) => (
              <li key={row.id}>
                <Link href={`/operations/subcontractors/${row.id}`} className="hover-card block rounded-3xl border border-line bg-card px-5 py-4">
                  <span className="flex flex-wrap items-center gap-2">
                    <span className="font-semibold">{row.name}</span>
                    <Badge tone={row.status === "on_hold" ? "pending" : "neutral"}>{STATUS[row.status] ?? row.status}</Badge>
                    {row.covered ? <Badge tone="good">Insurance in date</Badge> : <Badge tone="bad">No in-date insurance</Badge>}
                    {row.emailCheck ? <Badge tone="pending">Check email</Badge> : null}
                  </span>
                  <span className="mt-2 block text-sm text-grey">{[row.contactName, row.emails.join(", "), row.phone, row.regions.join(", ") || "No area limit", row.jobTypes.join(", ")].filter(Boolean).join(" · ")}</span>
                  {!row.covered ? <span className="mt-2 block text-sm font-semibold">Cannot be selected or emailed until insurance is in date.</span> : null}
                </Link>
              </li>
            ))}
          </ul>
        </>
      )}
    </div>
  );
}
