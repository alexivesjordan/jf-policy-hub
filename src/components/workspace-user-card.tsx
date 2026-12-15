"use client";

import { useActionState, useState } from "react";
import { PulseGrantFields } from "@/components/pulse-grant-fields";
import { Button, Input, Select } from "@/components/pulse/ui";
import { DeleteUserButton } from "@/components/delete-user-button";
import { saveWorkspaceUser } from "@/features/workspace/actions";
import { GRANT_MODULE_IDS, normaliseStoredLevel } from "@/lib/pulse-grants";
import { roleNeedsManager, WORKSPACE_ROLE_OPTIONS } from "@/lib/workspace-roles";

export type WorkspaceDirectoryUser = {
  id: string;
  email: string;
  first_name?: string;
  last_name?: string;
  full_name: string | null;
  workspace_role: string;
  manager_id?: string | null;
  is_active: boolean;
  team_member_type?: string;
  effective: Record<string, string>;
};

function levelFor(moduleId: string, effective: Record<string, string>) {
  return normaliseStoredLevel(effective[moduleId]);
}

export function WorkspaceUserCard({
  person,
  people,
  canEditRole,
  canDelete,
  deleteReason,
}: {
  person: WorkspaceDirectoryUser;
  people: { id: string; name: string }[];
  canEditRole: boolean;
  canDelete: boolean;
  deleteReason?: string | null;
}) {
  const [firstName, setFirstName] = useState(person.first_name ?? "");
  const [lastName, setLastName] = useState(person.last_name ?? "");
  const [role, setRole] = useState(person.workspace_role);
  const [managerId, setManagerId] = useState(person.manager_id ?? "");
  const [levels, setLevels] = useState<Record<string, string>>(() => Object.fromEntries(GRANT_MODULE_IDS.map((moduleId) => [moduleId, levelFor(moduleId, person.effective)])));
  const [teamMemberType, setTeamMemberType] = useState(person.team_member_type || "not_field_engineer");
  const [state, action, pending] = useActionState(saveWorkspaceUser, null);
  const full = role === "owner" || role === "admin";
  const roleLabel = WORKSPACE_ROLE_OPTIONS.find(([value]) => value === role)?.[1] ?? role;
  const managerOptions = people.filter((option) => option.id !== person.id);
  const lockedReason = role === "owner"
    ? "Owners have every pulse."
    : role === "admin"
      ? "Admins have every pulse."
      : undefined;

  return (
    <li className="rounded-3xl border border-line bg-card p-5">
      <form action={action} className="space-y-4">
        <input type="hidden" name="userId" value={person.id} />
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="text-sm">
            <span className="mb-1 block text-grey">First name</span>
            <Input name="firstName" required value={firstName} autoComplete="given-name" onChange={(event) => setFirstName(event.target.value)} />
          </label>
          <label className="text-sm">
            <span className="mb-1 block text-grey">Last name</span>
            <Input name="lastName" required value={lastName} autoComplete="family-name" onChange={(event) => setLastName(event.target.value)} />
          </label>
        </div>
        <label className="block text-sm">
          <span className="mb-1 block text-grey">Email</span>
          <Input value={person.email} readOnly aria-label="Email" />
        </label>
        <div className="flex flex-wrap gap-3">
          <label className="block text-sm">
            <span className="mb-1 block text-grey">Role</span>
            <Select
              name={canEditRole ? "workspaceRole" : undefined}
              value={role}
              disabled={!canEditRole}
              aria-label="Role"
              className="w-full sm:w-56"
              onChange={(event) => setRole(event.target.value)}
            >
              {WORKSPACE_ROLE_OPTIONS.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
              {WORKSPACE_ROLE_OPTIONS.some(([value]) => value === role) ? null : <option value={role}>{roleLabel}</option>}
            </Select>
          </label>
          <label className="block text-sm">
            <span className="mb-1 block text-grey">Status</span>
            <Select name="isActive" defaultValue={person.is_active ? "yes" : "no"} aria-label="Status" className="w-full sm:w-44">
              <option value="yes">Active</option>
              <option value="no">Deactivated</option>
            </Select>
          </label>
        </div>
        {roleNeedsManager(role) ? (
          <label className="block text-sm">
            <span className="mb-1 block text-grey">Manager</span>
            <Select
              name={canEditRole ? "managerId" : undefined}
              value={managerId}
              disabled={!canEditRole}
              aria-label="Manager"
              className="w-full sm:w-80"
              onChange={(event) => setManagerId(event.target.value)}
            >
              <option value="">None</option>
              {managerOptions.map((option) => <option key={option.id} value={option.id}>{option.name}</option>)}
            </Select>
          </label>
        ) : null}
        <PulseGrantFields
          levels={full ? Object.fromEntries(GRANT_MODULE_IDS.map((moduleId) => [moduleId, "edit"])) : levels}
          onLevel={(moduleId, level) => setLevels((current) => ({ ...current, [moduleId]: level }))}
          teamMemberType={teamMemberType}
          onTeamMemberType={setTeamMemberType}
          lockedReason={lockedReason}
        />
        {state?.message ? <p className="text-sm font-semibold text-red">{state.message}</p> : null}
        <Button type="submit" variant="secondary" disabled={pending}>{pending ? "Saving" : "Save"}</Button>
      </form>
      {canDelete ? <DeleteUserButton userId={person.id} name={person.full_name || person.email} /> : null}
      {deleteReason ? <p className="text-sm font-semibold text-ink">{deleteReason}</p> : null}
    </li>
  );
}
