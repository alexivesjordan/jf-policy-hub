import { estimateMilesFromKingsLynn, type DepotDistance } from "@/lib/pricer/postcode";
import { DEPOT } from "@/lib/pricer/postcode-areas";
import { normaliseUkPostcode } from "@/lib/quotes/postcode";

const METRES_PER_MILE = 1609.344;

export type DistanceLookup = {
  fetchImpl?: typeof fetch;
  readCache?: (postcode: string) => Promise<DepotDistance | null>;
  writeCache?: (postcode: string, distance: DepotDistance) => Promise<void>;
  /** Live router. Off under Vitest and fixture mode so quotes stay deterministic. */
  live?: boolean;
};

function liveEnabled(explicit: boolean | undefined) {
  if (explicit != null) return explicit;
  if (process.env.VITEST || process.env.PULSE_FIXTURE === "1") return false;
  return true;
}

export async function resolveDepotDistance(postcode: string, lookup: DistanceLookup = {}): Promise<DepotDistance> {
  const normalised = normaliseUkPostcode(postcode);
  const offline = estimateMilesFromKingsLynn(postcode);
  if (!offline.verified || !liveEnabled(lookup.live)) return offline;
  try {
    const cached = await lookup.readCache?.(normalised);
    if (cached?.verified && cached.miles != null) return cached;
  } catch {
    // A cache miss falls through to the router, then the area table.
  }
  const fetchImpl = lookup.fetchImpl ?? fetch;
  try {
    const live = await fetchRoadDistance(normalised, fetchImpl);
    if (live) {
      await lookup.writeCache?.(normalised, live).catch(() => undefined);
      return live;
    }
  } catch {
    // The area table is the offline distance.
  }
  return offline;
}

async function fetchRoadDistance(postcode: string, fetchImpl: typeof fetch): Promise<DepotDistance | null> {
  const compact = postcode.replace(/\s+/g, "");
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 2500);
  try {
    const coded = await fetchImpl(`https://api.postcodes.io/postcodes/${encodeURIComponent(compact)}`, { signal: controller.signal });
    if (!coded.ok) return null;
    const body = await coded.json() as { result?: { latitude?: number; longitude?: number } };
    const lat = body.result?.latitude;
    const lon = body.result?.longitude;
    if (lat == null || lon == null) return null;
    const route = await fetchImpl(
      `https://router.project-osrm.org/route/v1/driving/${DEPOT.lon},${DEPOT.lat};${lon},${lat}?overview=false`,
      { signal: controller.signal },
    );
    if (!route.ok) return null;
    const routed = await route.json() as { routes?: { distance?: number; duration?: number }[] };
    const leg = routed.routes?.[0];
    if (leg?.distance == null || leg.duration == null) return null;
    const miles = Math.round((leg.distance / METRES_PER_MILE) * 10) / 10;
    const minutes = Math.round((leg.duration / 60) * 10) / 10;
    const hours = leg.duration / 3600;
    return {
      miles,
      minutes,
      speedMph: hours > 0 ? Math.round((miles / hours) * 10) / 10 : 42,
      verified: true,
      method: "OSRM driving route from King's Lynn (PE30)",
    };
  } finally {
    clearTimeout(timer);
  }
}
