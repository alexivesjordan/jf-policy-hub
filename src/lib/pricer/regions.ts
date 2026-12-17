export const UK_REGIONS = [
  "scotland",
  "ireland",
  "wales",
  "north_east",
  "north_west",
  "yorkshire",
  "midlands",
  "east",
  "london",
  "south_east",
  "south_west",
] as const;

export type UkRegion = (typeof UK_REGIONS)[number];

const SCOTLAND = new Set(["AB", "DD", "DG", "EH", "FK", "G", "HS", "IV", "KA", "KW", "KY", "ML", "PA", "PH", "TD", "ZE"]);
const WALES = new Set(["CF", "LD", "LL", "NP", "SA"]);
const NORTH_EAST = new Set(["DH", "DL", "NE", "SR", "TS"]);
const NORTH_WEST = new Set(["BB", "BL", "CA", "CH", "CW", "FY", "IM", "L", "LA", "M", "OL", "PR", "SK", "WA", "WN"]);
const YORKSHIRE = new Set(["BD", "DN", "HD", "HG", "HU", "HX", "LS", "S", "WF", "YO"]);
const MIDLANDS = new Set(["B", "CV", "DE", "DY", "HR", "LE", "LN", "NG", "NN", "ST", "SY", "TF", "WR", "WS", "WV"]);
const EAST = new Set(["AL", "CB", "CM", "CO", "IP", "LU", "NR", "PE", "SG", "SS"]);
const LONDON = new Set(["BR", "CR", "DA", "E", "EC", "EN", "HA", "IG", "KT", "N", "NW", "RM", "SE", "SM", "SW", "TW", "UB", "W", "WC", "WD"]);
const SOUTH_EAST = new Set(["BN", "CT", "GU", "HP", "ME", "MK", "OX", "PO", "RG", "RH", "SL", "SO", "SP", "TN"]);
const SOUTH_WEST = new Set(["BA", "BH", "BS", "DT", "EX", "GL", "GY", "JE", "PL", "SN", "TA", "TQ", "TR"]);

const BY_AREA = new Map<string, UkRegion>();
for (const [region, areas] of [
  ["scotland", SCOTLAND],
  ["wales", WALES],
  ["north_east", NORTH_EAST],
  ["north_west", NORTH_WEST],
  ["yorkshire", YORKSHIRE],
  ["midlands", MIDLANDS],
  ["east", EAST],
  ["london", LONDON],
  ["south_east", SOUTH_EAST],
  ["south_west", SOUTH_WEST],
] as const) {
  for (const area of areas) BY_AREA.set(area, region);
}

const REGION_PHRASES: [string, UkRegion][] = [
  ["northern ireland", "ireland"],
  ["north east", "north_east"],
  ["northeast", "north_east"],
  ["north west", "north_west"],
  ["northwest", "north_west"],
  ["south east", "south_east"],
  ["southeast", "south_east"],
  ["south west", "south_west"],
  ["southwest", "south_west"],
  ["west country", "south_west"],
  ["yorkshire", "yorkshire"],
  ["midlands", "midlands"],
  ["scotland", "scotland"],
  ["ireland", "ireland"],
  ["wales", "wales"],
  ["london", "london"],
  ["east", "east"],
];

export function ukPostcodeArea(postcode: string) {
  const compact = postcode.toUpperCase().replace(/\s+/g, "");
  if (/^[A-Z]{1,2}\d[A-Z\d]?\d[A-Z]{2}$/.test(compact)) return compact.match(/^([A-Z]{1,2})/)?.[1] ?? "";
  return "";
}

export function eircodeRoutingKey(postcode: string) {
  const compact = postcode.toUpperCase().replace(/\s+/g, "");
  if (/^[AC-FHKNPRTV-Y]\d{2}[A-Z0-9]{4}$/.test(compact)) return compact.slice(0, 1);
  return "";
}

export function regionForPostcode(postcode: string): UkRegion | "" {
  const eircode = eircodeRoutingKey(postcode);
  if (eircode) return "ireland";
  const area = ukPostcodeArea(postcode);
  if (!area) return "";
  if (area === "BT") return "ireland";
  return BY_AREA.get(area) ?? "";
}

export function regionsNamed(labels: readonly string[]) {
  const found = new Set<UkRegion>();
  for (const label of labels) {
    const name = label.trim().toLowerCase();
    if (!name) continue;
    for (const [phrase, region] of REGION_PHRASES) {
      if (name.includes(phrase)) {
        found.add(region);
        break;
      }
    }
  }
  return found;
}

export function isUkWide(labels: readonly string[]) {
  const named = labels.map((label) => label.trim().toLowerCase()).filter(Boolean);
  if (named.length === 0) return true;
  return named.some((label) => label === "uk" || label === "united kingdom" || label === "nationwide");
}
