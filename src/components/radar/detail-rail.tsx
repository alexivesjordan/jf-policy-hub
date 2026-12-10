"use client";

import { useState, useTransition } from "react";
import { addOpportunityTask, addOpportunityTeammate, completeOpportunityTask, removeOpportunityTeammate } from "@/features/radar/detail-actions";
import type { RadarActionState } from "@/features/radar/actions";
import { shortDate } from "@/features/radar/labels";
import type { OpportunityDetail } from "@/features/radar/detail";
import { Button, Field, Input, Select } from "@/components/pulse/ui";

export function DetailRail({
  item,
  canEdit,
  owners,
}: {
  item: OpportunityDetail;
  canEdit: boolean;
  owners: { id: string; name: string }[];
}) {
  return (
    <div className="space-y-4">
      <Tasks item={item} canEdit={canEdit} />
      <Team item={item} canEdit={canEdit} owners={owners} />
    </div>
  );
}

function Tasks({ item, canEdit }: { item: OpportunityDetail; canEdit: boolean }) {
  const [message, setMessage] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const open = item.tasks.filter((task) => !task.completedAt);

  function run(action: () => Promise<RadarActionState>) {
    start(async () => {
      const result = await action();
      setMessage(result?.ok ? null : result?.message ?? null);
    });
  }

  return (
    <section className="space-y-3 rounded-3xl border border-line bg-card p-5">
      <div className="flex items-center justify-between">
        <h2 className="text-sm font-semibold">Tasks</h2>
        <p className="text-xs font-semibold text-muted-foreground">{open.length}</p>
      </div>
      {message ? <p className="text-sm" role="alert">{message}</p> : null}
      {item.tasks.length ? (
        <ul className="space-y-2">
          {item.tasks.map((task) => (
            <li key={task.id} className="flex items-start justify-between gap-3 text-sm">
              <div className="min-w-0">
                <p className={task.completedAt ? "text-muted-foreground line-through" : ""}>{task.title}</p>
                <p className="mt-0.5 text-xs text-muted-foreground">{[shortDate(task.dueOn), task.assignee].filter(Boolean).join(" · ")}</p>
              </div>
              {canEdit ? (
                <button
                  type="button"
                  className="hover-chip shrink-0 rounded-full border border-line px-3 py-1 text-xs font-semibold"
                  disabled={pending}
                  onClick={() => run(() => completeOpportunityTask(item.id, task.id, !task.completedAt))}
                >
                  {task.completedAt ? "Reopen" : "Done"}
                </button>
              ) : null}
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-sm text-muted-foreground">No tasks.</p>
      )}
      {canEdit ? (
        <form
          className="space-y-2 border-t border-line pt-3"
          onSubmit={(event) => {
            event.preventDefault();
            const data = new FormData(event.currentTarget);
            const form = event.currentTarget;
            run(async () => {
              const result = await addOpportunityTask(item.id, String(data.get("title") ?? ""), String(data.get("due_on") ?? ""));
              if (result?.ok) form.reset();
              return result;
            });
          }}
        >
          <Field label="Task">
            <Input name="title" maxLength={200} disabled={pending} />
          </Field>
          <Field label="Due">
            <Input name="due_on" type="date" disabled={pending} />
          </Field>
          <Button type="submit" variant="secondary" disabled={pending}>Add task</Button>
        </form>
      ) : null}
    </section>
  );
}

function Team({ item, canEdit, owners }: { item: OpportunityDetail; canEdit: boolean; owners: { id: string; name: string }[] }) {
  const [message, setMessage] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const available = owners.filter((owner) => !item.team.some((member) => member.id === owner.id));

  return (
    <section className="space-y-3 rounded-3xl border border-line bg-card p-5">
      <h2 className="text-sm font-semibold">Team</h2>
      {message ? <p className="text-sm" role="alert">{message}</p> : null}
      {item.team.length ? (
        <ul className="space-y-2">
          {item.team.map((member) => (
            <li key={member.id} className="flex items-center justify-between gap-3 text-sm">
              <span>{member.name}</span>
              {canEdit ? (
                <button
                  type="button"
                  className="hover-chip rounded-full border border-line px-3 py-1 text-xs font-semibold"
                  disabled={pending}
                  onClick={() => start(async () => {
                    const result = await removeOpportunityTeammate(item.id, member.id);
                    setMessage(result?.ok ? null : result?.message ?? null);
                  })}
                >
                  Remove
                </button>
              ) : null}
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-sm text-muted-foreground">No teammates.</p>
      )}
      {canEdit && available.length ? (
        <form
          className="flex flex-col gap-2 border-t border-line pt-3"
          onSubmit={(event) => {
            event.preventDefault();
            const profileId = String(new FormData(event.currentTarget).get("profile_id") ?? "");
            start(async () => {
              const result = await addOpportunityTeammate(item.id, profileId);
              setMessage(result?.ok ? null : result?.message ?? null);
            });
          }}
        >
          <Field label="Colleague">
            <Select name="profile_id" defaultValue={available[0]?.id ?? ""} disabled={pending}>
              {available.map((owner) => (
                <option key={owner.id} value={owner.id}>{owner.name}</option>
              ))}
            </Select>
          </Field>
          <Button type="submit" variant="secondary" disabled={pending}>Add</Button>
        </form>
      ) : null}
    </section>
  );
}
