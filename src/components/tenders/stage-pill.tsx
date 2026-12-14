import { ArrowRight, Check, Circle, CircleDashed, X } from "lucide-react";
import { STAGE_LABEL, type Stage } from "@/features/tenders/model";
import { cn } from "@/lib/utils";

const TONE: Record<Stage, string> = {
  to_qualify: "bg-orange-100 text-orange-950 dark:bg-orange-950 dark:text-orange-100",
  to_bid: "bg-violet-100 text-violet-950 dark:bg-violet-950 dark:text-violet-100",
  bid_submitted: "bg-sky-100 text-sky-950 dark:bg-sky-950 dark:text-sky-100",
  no_bid: "bg-neutral-200 text-neutral-800 dark:bg-neutral-800 dark:text-neutral-100",
  won: "bg-emerald-100 text-emerald-950 dark:bg-emerald-950 dark:text-emerald-100",
  lost: "bg-rose-100 text-rose-950 dark:bg-rose-950 dark:text-rose-100",
};

export function StagePill({ stage, className }: { stage: Stage; className?: string }) {
  const Icon = stage === "to_qualify" ? CircleDashed : stage === "to_bid" ? Circle : stage === "bid_submitted" ? ArrowRight : stage === "won" ? Check : X;
  return (
    <span className={cn("inline-flex max-w-full items-center gap-1.5 truncate rounded-full px-2.5 py-1 text-xs font-semibold", TONE[stage], className)}>
      <Icon className="size-3.5 shrink-0" aria-hidden="true" />
      {STAGE_LABEL[stage]}
    </span>
  );
}

export function PersonChip({ name }: { name: string | null }) {
  if (!name) return <span className="text-muted-foreground">Unassigned</span>;
  const letters = name.trim().split(/\s+/).slice(0, 2).map((part) => part[0]?.toUpperCase() ?? "").join("") || "?";
  return (
    <span className="inline-flex min-w-0 items-center gap-2">
      <span className="inline-flex size-6 shrink-0 items-center justify-center rounded-full bg-emerald-600 text-[10px] font-semibold text-white">{letters}</span>
      <span className="truncate">{name}</span>
    </span>
  );
}
