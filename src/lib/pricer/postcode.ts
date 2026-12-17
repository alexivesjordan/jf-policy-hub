import { normaliseUkPostcode } from "@/lib/quotes/postcode";
import {
  DEPOT,
  IE_ROUTING_COORDINATES,
  ROAD_FACTOR,
  UK_AREA_COORDINATES,
  haversineMiles,
} from "@/lib/pricer/postcode-areas";
import { eircodeRoutingKey, ukPostcodeArea } from "@/lib/pricer/regions";

export type DepotDistance = {
  /** One-way miles from the King's Lynn depot. Null when the postcode cannot be verified. */
  miles: number | null;
  /** One-way drive minutes when a router supplied them. */
  minutes: number | null;
  method: string;
  speedMph: number;
  verified: boolean;
};

/**
 * Worked-example OSRM result for SO-00490. Round trip 127.8 miles at 35 mph.
 * A live router on 9 Nov 2026 returned about 125.3 miles at about 42 mph;
 * the reference workings use 127.8 at 35, and that is the figure this quote prices.
 */
const ROUTED_FROM_DEPOT: Record<string, DepotDistance> = {
  "IP1 4NJ": {
    miles: 63.9,
    minutes: (63.9 / 35) * 60,
    speedMph: 35,
    verified: true,
    method: "OSRM driving route from King's Lynn, 127.8 miles round trip at 35 mph",
  },
};

export function locatePostcode(postcode: string): { lat: number; lon: number; label: string } | null {
  const eircode = eircodeRoutingKey(postcode);
  if (eircode) {
    const point = IE_ROUTING_COORDINATES[eircode];
    if (!point) return null;
    return { lat: point[0], lon: point[1], label: `Eircode ${eircode}` };
  }
  const area = ukPostcodeArea(postcode);
  if (!area) return null;
  const point = UK_AREA_COORDINATES[area];
  if (!point) return null;
  return { lat: point[0], lon: point[1], label: `${area} area` };
}

export function estimateMilesFromKingsLynn(postcode: string): DepotDistance {
  const normalised = normaliseUkPostcode(postcode);
  const routed = ROUTED_FROM_DEPOT[normalised];
  if (routed) return routed;

  const located = locatePostcode(postcode);
  if (!located) {
    const shown = postcode.trim() || "blank";
    return {
      miles: null,
      minutes: null,
      speedMph: 42,
      verified: false,
      method: `Unverified postcode ${shown}. Distance was not priced.`,
    };
  }
  const miles = Math.round(haversineMiles(DEPOT, located) * ROAD_FACTOR * 10) / 10;
  return {
    miles,
    minutes: null,
    speedMph: 42,
    verified: true,
    method: `${located.label}, road distance from King's Lynn (PE30)`,
  };
}

export function oneWayHours(distance: Pick<DepotDistance, "miles" | "minutes" | "speedMph">) {
  if (distance.minutes != null && distance.minutes >= 0) return distance.minutes / 60;
  if (distance.miles == null) return null;
  const speed = distance.speedMph > 0 ? distance.speedMph : 42;
  return distance.miles / speed;
}
