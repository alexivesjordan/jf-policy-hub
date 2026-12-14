import { connection } from "next/server";
import { Suspense } from "react";
import { redirect } from "next/navigation";
import { FieldFrame } from "@/components/field/frame";
import { fieldRole } from "@/features/field/queries";
import { listPulseTasks } from "@/features/operations/queries";
import { getCurrentProfile } from "@/lib/auth";
import Link from "next/link";
import { formatDate, formatTimestamp } from "@/lib/format";
import { serviceVisitHref, visitAudience } from "@/lib/service/visit-route";
import { isFixtureMode, isSupabaseConfigured } from "@/lib/env";

export const metadata = { title: "My tasks" };

export default function FieldTasksPage() {
  return (
    <Suspense fallback={<FieldFrame title="My tasks" back={{ href: "/field", label: "My jobs" }}><p className="text-grey">Loading...</p></FieldFrame>}>
      <Tasks />
    </Suspense>
  );
}

async function Tasks() {
  await connection();
  if (!isSupabaseConfigured() && !isFixtureMode()) {
    return <FieldFrame title="My tasks" back={{ href: "/field", label: "My jobs" }}><p>Add the Supabase keys, then open My tasks again.</p></FieldFrame>;
  }
  const profile = await getCurrentProfile();
  if (!profile) redirect("/login?next=/field/tasks");
  if (!profile.access_granted) redirect("/no-access");
  if (!profile.is_active) redirect("/account-inactive");
  let audience: "engineer" | "office" = "engineer";
  try {
    audience = visitAudience(await fieldRole());
  } catch {
    audience = "engineer";
  }
  const tasks = await listPulseTasks().catch(() => []);
  const mine = tasks.filter((task) => task.assignee_id === profile.id && task.status !== "done" && task.status !== "cancelled");
  return (
    <FieldFrame title="My tasks" back={{ href: "/field", label: "My jobs" }}>
      {mine.length === 0 ? <p>No open tasks.</p> : (
        <ul className="space-y-3">
          {mine.map((task) => (
            <li key={task.id} className="rounded-3xl border border-line bg-card px-4 py-3">
              <p className="font-semibold">{task.title}</p>
              {task.body ? <p className="mt-1 whitespace-pre-line text-sm text-grey">{task.body}</p> : null}
              <p className="mt-2 text-xs text-grey">{task.status.replaceAll("_", " ")}{task.was_late ? " · Late" : ""}{task.due_at ? ` · due ${formatDate(task.due_at)}` : ""} · {formatTimestamp(task.created_at)}</p>
              {task.entity_table === "installs" && task.entity_id ? (
                <Link href={`/field/${task.entity_id}`} className="hover-link mt-2 inline-flex min-h-12 items-center font-semibold underline decoration-red">Open the job</Link>
              ) : null}
              {task.entity_table === "service_visits" && task.entity_id ? (
                <Link href={serviceVisitHref(audience, task.entity_id)} className="hover-link mt-2 inline-flex min-h-12 items-center font-semibold underline decoration-red">Open the job</Link>
              ) : null}
            </li>
          ))}
        </ul>
      )}
    </FieldFrame>
  );
}
