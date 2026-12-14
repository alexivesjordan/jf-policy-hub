import { isLongInstall } from "@/lib/installs/status";
import { isWeekend, workingDaysFrom } from "@/lib/pulse/booking-range";

export type StartBlock = "Weekend" | "Spans a weekend";

function isoWeekKey(iso: string) {
  const date = new Date(`${iso}T12:00:00Z`);
  const dayNr = (date.getUTCDay() + 6) % 7;
  const thursday = new Date(date);
  thursday.setUTCDate(thursday.getUTCDate() - dayNr + 3);
  const firstThursday = new Date(Date.UTC(thursday.getUTCFullYear(), 0, 4));
  const firstDayNr = (firstThursday.getUTCDay() + 6) % 7;
  firstThursday.setUTCDate(firstThursday.getUTCDate() - firstDayNr);
  const week = 1 + Math.round((thursday.getTime() - firstThursday.getTime()) / 604800000);
  return `${thursday.getUTCFullYear()}-${week}`;
}

/**
 * A start date the crew cannot use.
 * Non-local multi-day installs must finish inside the same Monday–Friday.
 * Local installs may stop on Friday and resume on Monday.
 */
export function installStartBlock(start: string, installDays: number, local: boolean): StartBlock | null {
  if (isWeekend(start)) return "Weekend";
  if (isLongInstall(installDays)) return null;
  const days = workingDaysFrom(start, installDays, false);
  if (days[0] !== start || days.length < Math.max(1, Math.floor(installDays))) return "Weekend";
  if (!local && days.some((day) => isoWeekKey(day) !== isoWeekKey(start))) return "Spans a weekend";
  return null;
}

export function isLocalSite(oneWayMiles: number | null, maxMiles: number) {
  if (oneWayMiles == null || !Number.isFinite(oneWayMiles) || !Number.isFinite(maxMiles)) return false;
  return oneWayMiles <= maxMiles;
}
