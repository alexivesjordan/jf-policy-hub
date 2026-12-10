const HOST = "api.postcodes.io";

const NATION: Record<string, string> = {
  Scotland: "Scotland",
  Wales: "Wales",
  "Northern Ireland": "Northern Ireland",
};

export function postcodeUrl(postcode: string) {
  const compact = postcode.replace(/\s+/g, "");
  const url = new URL(`https://${HOST}/postcodes/${encodeURIComponent(compact)}`);
  if (url.protocol !== "https:" || url.hostname !== HOST || url.username || url.password) {
    throw new Error("The postcode lookup URL is not permitted.");
  }
  return url.toString();
}

export function itl1FromPostcodesIo(body: unknown) {
  const root = body && typeof body === "object" ? (body as { result?: unknown }) : {};
  const result = root.result && typeof root.result === "object" ? (root.result as Record<string, unknown>) : {};
  const region = typeof result.region === "string" ? result.region.trim() : "";
  const country = typeof result.country === "string" ? result.country.trim() : "";
  const district = typeof result.admin_district === "string" ? result.admin_district.trim() : "";
  const parish = typeof result.parish === "string" ? result.parish.trim() : "";
  const itl1 = region || NATION[country] || null;
  const place = district || parish || null;
  return { region: itl1, place };
}

export async function lookupPostcode(postcode: string, fetchImpl: typeof fetch = fetch) {
  const response = await fetchImpl(postcodeUrl(postcode), {
    method: "GET",
    redirect: "error",
    headers: { Accept: "application/json", "User-Agent": "JordanPulseRadar/1.0" },
    signal: AbortSignal.timeout(8_000),
    cache: "no-store",
  });
  if (!response.ok) return null;
  const type = response.headers.get("content-type") ?? "";
  if (!type.includes("json")) return null;
  return itl1FromPostcodesIo(await response.json());
}
