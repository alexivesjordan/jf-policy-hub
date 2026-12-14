import { calendarDaysUntil } from "@/features/radar/reminders";

export function londonToday(value = new Date()) {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Europe/London",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(value);
}

export function asDay(value: string | null | undefined) {
  if (!value) return null;
  const day = value.slice(0, 10);
  return /^\d{4}-\d{2}-\d{2}$/.test(day) ? day : null;
}

export function daysUntil(today: string, day: string | null) {
  if (!day) return null;
  return calendarDaysUntil(today, day);
}

/** Relative phrase for contract start and expiry. Short gaps stay in days. */
export function relativeWhen(today: string, day: string | null) {
  const days = daysUntil(today, day);
  if (days == null) return null;
  const abs = Math.abs(days);
  const ahead = days >= 0;
  if (abs === 0) return "today";
  if (abs < 31) {
    const unit = abs === 1 ? "day" : "days";
    return ahead ? `in ${abs} ${unit}` : `${abs} ${unit} ago`;
  }
  if (abs < 730) {
    const months = Math.max(1, Math.round(abs / 30.4375));
    const unit = months === 1 ? "month" : "months";
    return ahead ? `in ${months} ${unit}` : `${months} ${unit} ago`;
  }
  const years = Math.max(1, Math.round(abs / 365.25));
  const unit = years === 1 ? "year" : "years";
  return ahead ? `in ${years} ${unit}` : `${years} ${unit} ago`;
}
