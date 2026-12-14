"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/pulse/ui";
import { saveInstallWork, type InstallWorkTask } from "@/features/sales/install-actions";
import { ukDateLabel } from "@/lib/installs/status-ui";

export function InstallWorkTasks({ installId, tasks }: { installId: string; tasks: InstallWorkTask[] }) {
  if (tasks.length === 0) return null;
  return (
    <section className="rounded-3xl border border-line bg-card px-6 py-5 font-sans">
      <h2 className="font-display text-2xl">Tasks</h2>
      <ul className="mt-4 space-y-4">
        {tasks.map((task) => <TaskCard key={task.id} installId={installId} task={task} />)}
      </ul>
    </section>
  );
}

function TaskCard({ installId, task }: { installId: string; task: InstallWorkTask }) {
  const router = useRouter();
  const [items, setItems] = useState(task.items);
  const [orderNeeded, setOrderNeeded] = useState(task.orderNeeded);
  const [message, setMessage] = useState("");
  const [pending, setPending] = useState(false);
  const done = task.status === "done";
  const names = task.assignees.map((person) => person.name).join(", ");

  async function save(nextDone: boolean, nextItems = items, nextOrder = orderNeeded) {
    setPending(true);
    const result = await saveInstallWork(installId, task.id, nextDone, nextItems.map((item) => ({ key: item.key, done: item.done })), nextOrder);
    setMessage(result.message === "Saved." ? "" : result.message);
    setPending(false);
    if (result.ok) router.refresh();
  }

  return (
    <li className="rounded-2xl border border-line p-4">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <p className="font-semibold">{task.title}</p>
        <p className="text-sm">{done ? "Done" : "Open"}{task.wasLate ? " · Late" : ""}</p>
      </div>
      <p className="mt-1 text-sm text-grey">
        {names || "Unassigned"}
        {task.dueAt ? ` · due ${ukDateLabel(task.dueAt.slice(0, 10))}` : ""}
      </p>
      {items.length > 0 ? (
        <ul className="mt-3 space-y-1">
          {items.map((item) => (
            <li key={item.key}>
              <label className="flex min-h-11 items-center gap-3 rounded-xl px-2 text-sm hover:bg-muted">
                <input
                  type="checkbox"
                  checked={item.done}
                  disabled={pending || done}
                  onChange={(event) => {
                    const next = items.map((entry) => entry.key === item.key ? { ...entry, done: event.target.checked } : entry);
                    setItems(next);
                    void save(done, next, orderNeeded);
                  }}
                />
                <span>{item.label}</span>
              </label>
            </li>
          ))}
        </ul>
      ) : null}
      {task.kind === "kit" ? (
        <label className="mt-2 flex min-h-11 items-center gap-3 rounded-xl px-2 text-sm font-semibold hover:bg-muted">
          <input
            type="checkbox"
            checked={orderNeeded}
            disabled={pending}
            onChange={(event) => {
              setOrderNeeded(event.target.checked);
              void save(done, items, event.target.checked);
            }}
          />
          Order needed
        </label>
      ) : null}
      {done ? null : <Button className="mt-3" type="button" disabled={pending} onClick={() => void save(true)}>Complete</Button>}
      {message ? <p className="mt-2 text-sm">{message}</p> : null}
    </li>
  );
}
