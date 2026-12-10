export type ServiceSaveFailure = { ok: false; overlap?: boolean; message: string };

/** Turn a service RPC error into the message the form shows. Overlap stays a choice, not a blank save. */
export function classifyServiceSaveError(
  error: { message?: string; details?: string; hint?: string } | null | undefined,
  fallback: string,
): ServiceSaveFailure {
  const raw = [error?.message, error?.details, error?.hint].filter((part) => part?.trim()).join(" ");
  const marker = "app: ";
  const index = raw.lastIndexOf(marker);
  const message = index >= 0 ? raw.slice(index + marker.length).trim() : "";
  if (/these times overlap/i.test(message) || /these times overlap/i.test(raw)) {
    return { ok: false, overlap: true, message: message || raw.trim() };
  }
  if (message) return { ok: false, message };
  if (raw) console.error(raw);
  return { ok: false, message: fallback };
}

/** Pages that read a service visit's day, time, or crew. */
export function serviceVisitRefreshPaths(id?: string) {
  const paths = ["/service", "/service/day", "/operations/schedule"];
  if (id) {
    paths.push(`/service/visits/${id}`, `/service/day/${id}`, `/service/job/${id}`);
  }
  return paths;
}
