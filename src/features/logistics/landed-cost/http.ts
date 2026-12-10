const ALLOWED = ["https://www.trade-tariff.service.gov.uk/", "https://ec.europa.eu/taxation_customs/dds2/taric/"];
const RETRY_STATUSES = new Set([429, 502, 503, 504]);

function retryDelay(response: Response, attempt: number) {
  const header = Number(response.headers.get("retry-after"));
  if (Number.isFinite(header) && header > 0) return Math.min(header, 2) * 1000;
  return 500 * attempt;
}

export async function fetchOfficial(url: string) {
  if (!ALLOWED.some((prefix) => url.startsWith(prefix))) throw new Error("Lookup failed.");
  let response: Response | undefined;
  for (let attempt = 1; attempt <= 3; attempt += 1) {
    const current = await fetch(url, {
      headers: { accept: "application/json,text/csv,text/html;q=0.9", "user-agent": "JordanPulse/landed-cost" },
      signal: AbortSignal.timeout(12_000),
      cache: "no-store",
    });
    response = current;
    if (current.ok || current.status === 404 || !RETRY_STATUSES.has(current.status) || attempt === 3) break;
    await new Promise((resolve) => setTimeout(resolve, retryDelay(current, attempt)));
  }
  if (!response) throw new Error("The tariff service is unavailable.");
  if (response.status === 404) throw new Error("That commodity code was not found.");
  if (!response.ok) throw new Error("The tariff service is unavailable.");
  return response.text();
}
