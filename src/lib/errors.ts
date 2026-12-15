export function isWorkspaceDenial(error: { message?: string; details?: string } | null | undefined) {
  const message = `${error?.message ?? ""} ${error?.details ?? ""}`;
  return /only a workspace owner or admin/i.test(message);
}

export function messageFromError(
  error: { message?: string; details?: string } | null | undefined,
  fallback: string,
) {
  const message = `${error?.message ?? ""} ${error?.details ?? ""}`;
  if (message.includes("installs_quote_id_key")) {
    return "This quote has changed. Reload the order.";
  }
  const marker = "app: ";
  const index = message.lastIndexOf(marker);
  if (index >= 0) return message.slice(index + marker.length);
  if (message) console.error(message);
  return fallback;
}

/** The database reason a booking was refused, including errors that are not marked app:. */
export function bookingRefusalMessage(
  error: { message?: string; details?: string } | null | undefined,
  fallback: string,
) {
  const message = `${error?.message ?? ""} ${error?.details ?? ""}`;
  if (message.includes("installs_quote_id_key")) {
    return "This quote has changed. Reload the order.";
  }
  const marker = "app: ";
  const index = message.lastIndexOf(marker);
  if (index >= 0) {
    const reason = message.slice(index + marker.length).trim();
    if (reason) return reason;
  }
  const line = (error?.message ?? "").split("\n")[0].replace(/^ERROR:\s*/i, "").trim();
  if (!line || line.length > 300) return fallback;
  if (/password|secret|api[_-]?key|bearer\s/i.test(line)) return fallback;
  return line;
}
