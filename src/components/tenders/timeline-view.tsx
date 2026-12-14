import { dateLabel } from "@/features/tenders/format";
import type { TimelineStep } from "@/features/tenders/timeline";
import { cn } from "@/lib/utils";

const DOT = {
  pipeline: "border-teal-500 bg-teal-500",
  tender: "border-rose-500 bg-transparent",
  award: "border-emerald-600 bg-emerald-600",
} as const;

export function TimelineView({ steps }: { steps: TimelineStep[] }) {
  if (!steps.length) return <p className="text-sm text-muted-foreground">No dates yet.</p>;
  return (
    <ol className="space-y-6">
      {steps.map((step) => (
        <li key={step.key} className="grid grid-cols-[1.25rem_minmax(0,1fr)] gap-x-4">
          <span className={cn("mt-1 size-3.5 rounded-full border-2", DOT[step.tone])} aria-hidden="true" />
          <div className="min-w-0 space-y-3">
            <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
              <h3 className="text-sm font-semibold">{step.title}</h3>
              {step.href ? (
                <a href={step.href} target="_blank" rel="noreferrer" className="hover-link max-w-full truncate text-sm font-semibold text-primary underline">
                  {step.noticeTitle}
                </a>
              ) : step.noticeTitle ? (
                <span className="max-w-full truncate text-sm text-muted-foreground">{step.noticeTitle}</span>
              ) : null}
              {step.current ? <span className="text-xs text-muted-foreground">Current</span> : null}
            </div>
            <dl className="grid gap-2 sm:grid-cols-[9rem_minmax(0,1fr)]">
              {step.facts.map((fact) => (
                <div key={`${step.key}-${fact.label}`} className="contents">
                  <dt className="text-sm text-muted-foreground">{fact.label}</dt>
                  <dd className="text-sm">
                    {dateLabel(fact.date)}
                    {fact.relative ? <span className="text-muted-foreground"> ({fact.relative})</span> : null}
                  </dd>
                </div>
              ))}
            </dl>
          </div>
        </li>
      ))}
    </ol>
  );
}
