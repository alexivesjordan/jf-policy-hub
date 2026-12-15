export { INSTALL_STATUSES, installStatusLabel } from "@/lib/installs/status";

export function ukDateLabel(value: unknown) {
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(value ?? ""));
  if (!match) return "Not set";
  return `${match[3]}/${match[2]}/${match[1]}`;
}
