"use client";

import { useActionState, useState } from "react";
import { PulseGrantFields } from "@/components/pulse-grant-fields";
import { Button, Input } from "@/components/pulse/ui";
import { inviteWorkspaceUser } from "@/features/workspace/actions";
import { GRANT_MODULE_IDS } from "@/lib/pulse-grants";

export function WorkspaceInviteForm() {
  const [state, action, pending] = useActionState(inviteWorkspaceUser, null);
  const [firstName, setFirstName] = useState("");
  const [lastName, setLastName] = useState("");
  const [levels, setLevels] = useState(() => Object.fromEntries(GRANT_MODULE_IDS.map((moduleId) => [moduleId, "none"])));
  const [teamMemberType, setTeamMemberType] = useState("not_field_engineer");
  return (
    <form action={action} className="grid gap-4 rounded-3xl border border-line bg-card p-5">
      <div className="grid gap-3 md:grid-cols-3">
        <label className="text-sm">
          <span className="mb-1 block text-grey">First name</span>
          <Input name="firstName" required autoComplete="given-name" value={firstName} onChange={(event) => setFirstName(event.target.value)} />
        </label>
        <label className="text-sm">
          <span className="mb-1 block text-grey">Last name</span>
          <Input name="lastName" required autoComplete="family-name" value={lastName} onChange={(event) => setLastName(event.target.value)} />
        </label>
        <label className="text-sm">
          <span className="mb-1 block text-grey">Email</span>
          <Input name="email" type="email" required placeholder="name@jordanfitness.com" />
        </label>
      </div>
      <PulseGrantFields
        levels={levels}
        onLevel={(moduleId, level) => setLevels((current) => ({ ...current, [moduleId]: level }))}
        teamMemberType={teamMemberType}
        onTeamMemberType={setTeamMemberType}
      />
      {state?.message ? <p className="text-sm font-semibold text-red">{state.message}</p> : null}
      <div>
        <Button type="submit" disabled={pending}>{pending ? "Sending" : "Send invite"}</Button>
      </div>
    </form>
  );
}
