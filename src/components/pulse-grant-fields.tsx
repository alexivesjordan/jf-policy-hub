"use client";

import { Select } from "@/components/pulse/ui";
import { GRANT_CHOICES, TEAM_MEMBER_TYPES, type TeamMemberType } from "@/lib/pulse-grants";
import { pulseModules } from "@/modules/registry";
import { cn } from "@/lib/utils";

const TYPE_LABELS: Record<TeamMemberType, string> = {
  primary_field_engineer: "Primary Field Engineer",
  secondary_field_engineer: "Secondary Field Engineer",
  not_field_engineer: "Not a field engineer",
};

export function PulseGrantFields({
  levels,
  onLevel,
  teamMemberType,
  onTeamMemberType,
  lockedReason,
}: {
  levels: Record<string, string>;
  onLevel: (moduleId: string, level: string) => void;
  teamMemberType: string;
  onTeamMemberType: (value: string) => void;
  lockedReason?: string;
}) {
  const locked = Boolean(lockedReason);
  return (
    <div className="space-y-4">
      <div className="space-y-2">
        {pulseModules.map((module) => {
          const selected = levels[module.id] ?? "none";
          return (
            <div key={module.id} className="flex flex-col gap-2 rounded-2xl border border-line px-3 py-3 sm:flex-row sm:items-center sm:justify-between">
              <span className="text-sm font-semibold text-ink" id={`pulse-${module.id}`}>{module.name}</span>
              <div role="radiogroup" aria-labelledby={`pulse-${module.id}`} className="flex flex-wrap gap-1">
                {GRANT_CHOICES.map(([value, label]) => {
                  const on = selected === value;
                  return (
                    <label
                      key={value}
                      className={cn(
                        "hover-chip inline-flex min-h-11 cursor-pointer items-center rounded-full px-3 text-sm font-semibold",
                        on ? "bg-red text-white" : "border border-line text-ink",
                        locked && "pointer-events-none opacity-60",
                      )}
                    >
                      <input
                        className="sr-only"
                        type="radio"
                        name={`level-${module.id}`}
                        value={value}
                        checked={on}
                        disabled={locked}
                        onChange={() => onLevel(module.id, value)}
                      />
                      {label}
                    </label>
                  );
                })}
              </div>
            </div>
          );
        })}
      </div>
      {lockedReason ? <p className="text-sm font-semibold text-ink">{lockedReason}</p> : null}
      <label className="block text-sm">
        <span className="mb-1 block text-grey">Team member type</span>
        <Select
          name="teamMemberType"
          value={teamMemberType}
          aria-label="Team member type"
          className="w-full sm:w-80"
          onChange={(event) => onTeamMemberType(event.target.value)}
        >
          {TEAM_MEMBER_TYPES.map((value) => (
            <option key={value} value={value}>{TYPE_LABELS[value]}</option>
          ))}
        </Select>
      </label>
    </div>
  );
}
