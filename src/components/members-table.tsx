"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { Filter, Search } from "lucide-react";
import { ResendInviteButton } from "@/components/resend-invite-button";
import { emptyPanelClass, searchPillClass, tableHeadCellClass, tableHeadRowClass, tableScrollClass } from "@/components/pulse/list-chrome";
import { Select } from "@/components/pulse/ui";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { memberMatches, memberName, pulseSummary, teamNames, type MemberRow } from "@/lib/members";

function signedIn(value: string | null | undefined) {
  if (!value) return "—";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "—";
  return date.toLocaleString("en-GB", { dateStyle: "medium", timeStyle: "short" });
}

export function MembersTable({ people, teams }: { people: MemberRow[]; teams: string[] }) {
  const [query, setQuery] = useState("");
  const [role, setRole] = useState("");
  const [team, setTeam] = useState("");
  const [status, setStatus] = useState("");
  const rows = useMemo(
    () => people.filter((person) => memberMatches(person, { query, role, team, status })),
    [people, query, role, team, status],
  );
  const filters = [role, team, status].filter(Boolean).length;
  return (
    <div className="min-w-0 space-y-4">
      <div className="flex flex-wrap items-center gap-3">
        <label className="relative min-w-56 flex-1">
          <span className="sr-only">Search</span>
          <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-grey" aria-hidden="true" />
          <input className={searchPillClass} value={query} onChange={(event) => setQuery(event.target.value)} aria-label="Search" placeholder="Search" />
        </label>
        <Popover>
          <PopoverTrigger className="hover-chip inline-flex h-11 items-center gap-2 rounded-full border border-line bg-card px-4 text-sm font-semibold">
            <Filter className="size-4" aria-hidden="true" />
            Filter
            {filters ? <span className="rounded-full bg-ink px-1.5 text-xs text-paper">{filters}</span> : null}
          </PopoverTrigger>
          <PopoverContent align="start" className="w-72 space-y-3 p-4">
            <label className="block text-sm font-semibold">
              Role
              <Select className="mt-1" value={role} onChange={(event) => setRole(event.target.value)} aria-label="Role">
                <option value="">Any</option>
                <option value="owner">Owner</option>
                <option value="admin">Admin</option>
                <option value="manager">Manager</option>
                <option value="member">Member</option>
                <option value="guest">Guest</option>
              </Select>
            </label>
            <label className="block text-sm font-semibold">
              Team
              <Select className="mt-1" value={team} onChange={(event) => setTeam(event.target.value)} aria-label="Team">
                <option value="">Any</option>
                {teams.map((name) => <option key={name} value={name}>{name}</option>)}
              </Select>
            </label>
            <label className="block text-sm font-semibold">
              Status
              <Select className="mt-1" value={status} onChange={(event) => setStatus(event.target.value)} aria-label="Status">
                <option value="">Any</option>
                <option value="active">Active</option>
                <option value="inactive">Inactive</option>
              </Select>
            </label>
          </PopoverContent>
        </Popover>
        <p className="ml-auto text-sm text-grey">{rows.length} {rows.length === 1 ? "member" : "members"}</p>
      </div>
      {rows.length === 0 ? <p className={emptyPanelClass}>No one matches</p> : null}
      {rows.length > 0 ? (
        <div className={`hidden md:block ${tableScrollClass}`}>
          <table className="w-full text-left text-sm">
            <thead>
              <tr className={tableHeadRowClass}>
                <th className={tableHeadCellClass}>Name</th>
                <th className={tableHeadCellClass}>Role</th>
                <th className={tableHeadCellClass}>Teams</th>
                <th className={tableHeadCellClass}>Pulses</th>
                <th className={tableHeadCellClass}>Two-step</th>
                <th className={tableHeadCellClass}>Last sign-in</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((person) => (
                <tr key={person.id} className="hover-row border-b border-line last:border-0">
                  <td className="px-4 py-4">
                    <div className="flex flex-wrap items-center gap-2">
                      <Link href={`/settings/workspace/members/${person.id}`} className="hover-surface flex min-h-11 items-center font-semibold outline-none focus-visible:ring-3 focus-visible:ring-ring/50">
                        {memberName(person)}
                      </Link>
                      {person.last_sign_in_at ? null : <ResendInviteButton email={person.email} name={memberName(person)} />}
                    </div>
                  </td>
                  <td className="px-4 py-4 capitalize">{person.workspace_role}</td>
                  <td className="px-4 py-4">{teamNames(person).join(", ") || "—"}</td>
                  <td className="px-4 py-4">{pulseSummary(person.access) || "—"}</td>
                  <td className="px-4 py-4">
                    <span className="inline-flex rounded-full border border-line px-2.5 py-1 text-xs font-semibold">{person.two_step ? "On" : "Off"}</span>
                  </td>
                  <td className="px-4 py-4 text-grey">{signedIn(person.last_sign_in_at)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : null}
      <ul className="space-y-3 md:hidden">
        {rows.map((person) => (
          <li key={person.id} className="rounded-3xl border border-line bg-card">
            <Link href={`/settings/workspace/members/${person.id}`} className="hover-surface block min-h-11 px-4 py-4 outline-none focus-visible:ring-3 focus-visible:ring-ring/50">
              <span className="block font-semibold">{memberName(person)}</span>
              <span className="mt-1 block text-sm capitalize text-grey">{person.workspace_role} · {person.two_step ? "Two-step on" : "Two-step off"}</span>
              <span className="mt-1 block text-sm text-grey">{teamNames(person).join(", ") || "No team"}</span>
            </Link>
            {person.last_sign_in_at ? null : (
              <div className="px-4 pb-3">
                <ResendInviteButton email={person.email} name={memberName(person)} />
              </div>
            )}
          </li>
        ))}
      </ul>
    </div>
  );
}
