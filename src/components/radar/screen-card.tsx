"use client";

import { useState, useTransition } from "react";
import { setScreenOverride } from "@/features/radar/detail-actions";
import type { OpportunityDetail } from "@/features/radar/detail";
import { SCREEN_CATEGORY_OPTIONS, optionLabel, shortDate } from "@/features/radar/labels";
import { screenHidden } from "@/features/radar/screen-state";
import { Button } from "@/components/pulse/ui";

export function ScreenCard({ item, canEdit }: { item: OpportunityDetail; canEdit: boolean }) {
  const [note, setNote] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const [localOverride, setLocalOverride] = useState<{ id: string; value: string } | null>(null);
  const override = localOverride?.id === item.id ? localOverride.value : item.screenOverride;
  const hidden = screenHidden({ screen_status: item.screenStatus, screen_override: override });
  const reason = item.screenReason?.trim() ?? "";
  const category = optionLabel(SCREEN_CATEGORY_OPTIONS, item.screenCategory);
  const when = shortDate(item.screenedAt);
  const meta = [
    override === "restored" ? "Restored" : "",
    override === "rejected" ? "Rejected by you" : "",
    category,
    item.screenFitScore == null ? "" : `Fit ${item.screenFitScore}`,
    when,
  ].filter(Boolean).join(" · ");
  const summary = item.screenStatus === "not_screened" && !reason
    ? (override === "rejected" ? "Rejected by you" : "Not screened")
    : reason || "Not screened";

  function choose(choice: "restored" | "rejected") {
    setLocalOverride({ id: item.id, value: choice });
    start(async () => {
      const result = await setScreenOverride(item.id, choice);
      if (!result?.ok) setLocalOverride(null);
      setNote(result?.message ?? "");
    });
  }

  return (
    <section className="w-full max-w-full rounded-3xl border border-line bg-card p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0 space-y-1">
          <h2 className="text-xs font-semibold uppercase tracking-[0.14em] text-muted-foreground">AI summary</h2>
          <p className="text-sm leading-6">{summary}</p>
          {meta ? <p className="text-xs text-muted-foreground">{meta}</p> : null}
        </div>
        {canEdit ? (
          <Button type="button" variant="secondary" disabled={pending} onClick={() => choose(hidden ? "restored" : "rejected")}>
            {hidden ? "Restore" : "Reject"}
          </Button>
        ) : null}
      </div>
      {note ? <p className="mt-2 text-sm" role="status">{note}</p> : null}
    </section>
  );
}
