/** Paths a signed-in person can still open while two-step is due. */
export const PUBLIC_PREFIXES = [
  "/login",
  "/auth/",
  "/account-inactive",
  "/no-access",
  "/access",
  "/waiver",
  "/visit",
  "/two-step-preview",
  "/api/access/media",
  "/api/amendments",
  "/api/policies",
  "/track",
  "/api/track",
];

/** Cron calls this with no session. The route itself rejects a missing Bearer CRON_SECRET. */
export const CRON_PATHS = [
  "/api/orbit/sync-products",
  "/api/orbit/access-reminders",
  "/api/orbit/archive-installs",
  "/api/hr/bank-holidays",
  "/api/sales/radar/ingest",
];

/** Resend inbound. The route verifies the Svix signature and does not use a session. */
export const WEBHOOK_PATHS = ["/api/orbit/inbound-email"];

export function isPublicPath(path: string) {
  if (path.startsWith("/_next/") || path === "/favicon.ico") return true;
  if (CRON_PATHS.includes(path) || WEBHOOK_PATHS.includes(path)) return true;
  return PUBLIC_PREFIXES.some((prefix) => path === prefix || path.startsWith(prefix));
}

/** Signed-in routes that must keep working while two-step is due. */
export function isTwoStepExemptPath(path: string) {
  return isPublicPath(path);
}

/** Due users keep the page URL. API calls and server actions fail closed. */
export function shouldDenyTwoStepRequest(input: { pathname: string; nextAction: boolean }) {
  if (isTwoStepExemptPath(input.pathname)) return false;
  return input.pathname.startsWith("/api") || input.nextAction;
}
