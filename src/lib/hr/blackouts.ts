export type BlackoutWindow = {
  id: string;
  scope: "company" | "department";
  department: string | null;
  startDate: string;
  endDate: string;
  label: string;
};

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

export function formatPulseDay(iso: string) {
  const [year, month, day] = iso.slice(0, 10).split("-");
  const monthIndex = Number(month) - 1;
  if (!year || monthIndex < 0 || monthIndex > 11 || !day) return iso.slice(0, 10);
  return `${Number(day)} ${MONTHS[monthIndex]} ${year}`;
}

function sameDepartment(left: string | null | undefined, right: string | null | undefined) {
  const a = left?.trim().toLowerCase() ?? "";
  const b = right?.trim().toLowerCase() ?? "";
  return a.length > 0 && a === b;
}

/** Company blackouts, plus a department blackout when it is that person's department. */
export function matchingBlackouts(start: string, end: string, department: string | null | undefined, blackouts: BlackoutWindow[]) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(start) || !/^\d{4}-\d{2}-\d{2}$/.test(end) || end < start) return [];
  return blackouts.filter((item) => {
    if (item.endDate < start || item.startDate > end) return false;
    if (item.scope === "company") return true;
    return sameDepartment(item.department, department);
  });
}

/** Names the overlapping blackout. Submission and approval stay available. */
export function blackoutWarning(matches: BlackoutWindow[], audience: "request" | "review") {
  if (matches.length === 0) return null;
  const names = matches.map((item) => `${item.label} (${formatPulseDay(item.startDate)} – ${formatPulseDay(item.endDate)})`).join("; ");
  const tail = audience === "review" ? "You can still approve it." : "You can still send it.";
  return `Overlaps ${names}. ${tail}`;
}
