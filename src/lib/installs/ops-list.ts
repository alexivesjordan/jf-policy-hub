import { boardColumn, type InstallStatus } from "@/lib/installs/status";

export type InstallListView = "requested" | "upcoming" | "current" | "previous";

export type InstallListRow = {
  id: string;
  customerName: string;
  orderNumber: string;
  startOn: string;
  endOn: string;
  lengthDays: number | null;
  status: string;
  installers: string[];
  vehicles: string[];
  repName: string;
};

export type InstallListSort = "customer" | "dates" | "length" | "status" | "installers" | "vehicle" | "rep";

const STATUS_RANK: Record<string, number> = {
  requested: 0,
  form_sent: 1,
  form_done: 2,
  qc: 3,
  in_progress: 4,
  awaiting_feedback: 5,
  completed: 6,
  cancelled: 7,
  quoting: 8,
};

export function installListView(row: Pick<InstallListRow, "status" | "startOn" | "endOn">, today: string): InstallListView {
  const status = boardColumn(row.status) as InstallStatus | "quoting";
  if (status === "requested") return "requested";
  if (status === "cancelled" || status === "completed" || status === "awaiting_feedback") return "previous";
  if (status === "in_progress") return "current";
  if (row.startOn && row.endOn && row.startOn <= today && row.endOn >= today) return "current";
  if (row.endOn && row.endOn < today) return "previous";
  return "upcoming";
}

export function filterInstallList(rows: InstallListRow[], view: InstallListView, today: string, query: string) {
  const needle = query.trim().toLowerCase();
  return rows.filter((row) => {
    if (installListView(row, today) !== view) return false;
    if (!needle) return true;
    const haystack = [row.customerName, row.orderNumber, row.repName, ...row.installers, ...row.vehicles].join(" ").toLowerCase();
    return haystack.includes(needle);
  });
}

export function sortInstallList(rows: InstallListRow[], sort: InstallListSort, direction: "asc" | "desc") {
  const factor = direction === "asc" ? 1 : -1;
  return [...rows].sort((a, b) => factor * compareInstall(a, b, sort));
}

function compareInstall(a: InstallListRow, b: InstallListRow, sort: InstallListSort) {
  if (sort === "customer") return text(a.customerName, b.customerName) || text(a.startOn, b.startOn);
  if (sort === "dates") return text(a.startOn, b.startOn) || text(a.endOn, b.endOn);
  if (sort === "length") return (a.lengthDays ?? -1) - (b.lengthDays ?? -1);
  if (sort === "status") return (STATUS_RANK[boardColumn(a.status)] ?? 9) - (STATUS_RANK[boardColumn(b.status)] ?? 9);
  if (sort === "installers") return text(a.installers.join(", "), b.installers.join(", "));
  if (sort === "vehicle") return text(a.vehicles.join(", "), b.vehicles.join(", "));
  return text(a.repName, b.repName);
}

function text(a: string, b: string) {
  return a.localeCompare(b, "en-GB", { sensitivity: "base" });
}
