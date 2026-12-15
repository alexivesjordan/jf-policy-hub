/** One install status list for sales and operations. */
export const INSTALL_STATUSES = [
  ["requested", "Requested"],
  ["form_sent", "Booked (Access form sent)"],
  ["form_done", "Booked (Access form completed)"],
  ["qc", "QC"],
  ["in_progress", "In progress"],
  ["awaiting_feedback", "Completed (Awaiting feedback)"],
  ["completed", "Completed"],
  ["cancelled", "Cancelled"],
] as const;

export type InstallStatus = (typeof INSTALL_STATUSES)[number][0];

/** Quoting stays for a subcontractor quote that has not been awarded. */
export const BOARD_COLUMNS = [["quoting", "Quoting"], ...INSTALL_STATUSES] as const;

export const REQUESTED_NOTICE = "These dates are requested, not confirmed. Waiting for operations to confirm.";

export const LONG_INSTALL_DAYS = 4;

const LEGACY: Record<string, InstallStatus | "quoting"> = {
  quoting: "quoting",
  booked: "form_sent",
  scheduled: "form_sent",
  awaiting_access: "form_sent",
  ready: "form_done",
};

export function isLongInstall(days: number) {
  return Math.max(1, Math.floor(days) || 1) >= LONG_INSTALL_DAYS;
}

export function boardColumn(status: unknown) {
  const value = String(status ?? "");
  if (INSTALL_STATUSES.some(([id]) => id === value) || value === "quoting") return value;
  return LEGACY[value] ?? "form_sent";
}

export function installStatusLabel(status: unknown) {
  const column = boardColumn(status);
  return BOARD_COLUMNS.find(([id]) => id === column)?.[1] ?? "Requested";
}

export function isLiveInstallStatus(status: unknown) {
  const column = boardColumn(status);
  return column !== "quoting" && column !== "requested" && column !== "cancelled";
}
