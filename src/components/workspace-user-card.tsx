"use client";

import { useActionState, useState } from "react";
import { PulseGrantFields } from "@/components/pulse-grant-fields";
import { Button, Input, Select } from "@/components/pulse/ui";
import { DeleteUserButton } from "@/components/delete-user-button";
import { saveWorkspaceUser } from "@/features/workspace/actions";
import { GRANT_MODULE_IDS, normaliseStoredLevel } from "@/lib/pulse-grants";

export type WorkspaceDirectoryUser = {
  id: string;
  email: string;
  first_name?: string;
  last_name?: string;
  full_name: string | null;
  workspace_role: string;
  is_active: boolean;
  team_member_type?: string;
  effective: Record<string, string>;
};

function levelFor(moduleId: string, effective: Record<string, string>) {
  return normaliseStoredLevel(effective[moduleId]);
}

export function WorkspaceUserCard({ person }: { person: WorkspaceDirectoryUser }) {
  const [firstName, setFirstName] = useState(person.first_name ?? "");
  const [lastName, setLastName] = useState(person.last_name ?? "");
  const [levels, setLevels] = useState<Record<string, string>>(() => Object.fromEntries(GRANT_MODULE_IDS.map((moduleId) => [moduleId, levelFor(moduleId, person.effective)])));
  const [teamMemberType, setTeamMemberType] = useState(person.team_member_type || "not_field_engineer");
  const [state, action, pending] = useActionState(saveWorkspaceUser, null);
  const full = person.workspace_role === "owner" || person.workspace_role === "admin";
  const lockedReason = person.workspace_role === "owner"
    ? "Owners have every pulse."
    : person.workspace_role === "admin"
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
        <label className="block text-sm">
          <span className="mb-1 block text-grey">Status</span>
          <Select name="isActive" defaultValue={person.is_active ? "yes" : "no"} aria-label="Status" className="w-full sm:w-44">
            <option value="yes">Active</option>
            <option value="no">Deactivated</option>
          </Select>
        </label>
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
      <DeleteUserButton userId={person.id} name={person.full_name || person.email} />
    </li>
  );
}
