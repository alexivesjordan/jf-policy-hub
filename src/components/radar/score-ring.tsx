import { scoreBand } from "@/features/radar/labels";
import { cn } from "@/lib/utils";

export function ScoreRing({ score }: { score: number }) {
  const value = Math.max(0, Math.min(100, Math.round(score)));
  const radius = 28;
  const circumference = 2 * Math.PI * radius;
  const filled = (value / 100) * circumference;
  const band = scoreBand(value);
  return (
    <div className="relative size-20 shrink-0" aria-label={`Score ${value}`}>
      <svg viewBox="0 0 72 72" className="size-20 -rotate-90">
        <circle cx="36" cy="36" r={radius} className="fill-none stroke-muted" strokeWidth="6" />
        <circle
          cx="36"
          cy="36"
          r={radius}
          className={cn("fill-none", band === "hot" ? "stroke-primary" : band === "warm" ? "stroke-foreground" : "stroke-muted-foreground")}
          strokeWidth="6"
          strokeLinecap="round"
          strokeDasharray={`${filled} ${circumference}`}
        />
      </svg>
      <span className="absolute inset-0 grid place-items-center font-mono text-lg font-semibold tabular-nums text-foreground">{value}</span>
    </div>
  );
}
