"use client";

import { useActionState } from "react";
import { Banner } from "@/components/pulse/ui";
import { pencilJobDay } from "@/features/operations/price-actions";
import { planDay, type PoolResource } from "@/lib/pulse/availability";
import type { JobRequirements } from "@/lib/pulse/requirements";

export function PencilCalendar({
  jobId,
  requirements,
  resources,
  busyByDay,
  days,
  revealResources = true,
}: {
  jobId: string;
  requirements: JobRequirements;
  resources: PoolResource[];
  busyByDay: Record<string, string[]>;
  days: string[];
  revealResources?: boolean;
}) {
  const [state, action, pending] = useActionState(pencilJobDay, null);

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4 lg:grid-cols-7">
        {days.map((day) => {
          const plan = planDay(requirements, resources, new Set(busyByDay[day] ?? []));
          const label = new Date(`${day}T12:00:00Z`).toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" });
          if (!plan.selectable) {
            return (
              <button
                key={day}
                type="button"
                className="hover-card rounded-2xl border border-line bg-card px-3 py-3 text-left text-sm text-grey"
                title={revealResources ? plan.summary : undefined}
              >
                <span className="block font-semibold text-ink">{label}</span>
                <span className="mt-2 block text-xs leading-5">{revealResources ? plan.summary : "Unavailable"}</span>
              </button>
            );
          }
          return (
            <form key={day} action={action}>
              <input type="hidden" name="jobId" value={jobId} />
              <input type="hidden" name="day" value={day} />
              <button
                type="submit"
                disabled={pending}
                className="hover-card h-full w-full rounded-2xl border border-red bg-card px-3 py-3 text-left text-sm text-ink hover:bg-red hover:text-white"
                title={revealResources ? plan.summary : undefined}
              >
                <span className="block font-semibold">{label}</span>
                <span className="mt-2 block text-xs">{revealResources ? "All resources free" : "Available"}</span>
              </button>
            </form>
          );
        })}
      </div>
      {state ? <Banner tone={state.ok ? "success" : "error"}>{state.message}</Banner> : null}
    </div>
  );
}
