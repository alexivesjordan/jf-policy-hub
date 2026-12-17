import type { AccessAnswers } from "@/lib/installs/access-answers";
import { oneWayHours, type DepotDistance } from "@/lib/pricer/postcode";
import { roundMoney } from "@/lib/pricer/rates";

export const RATE_CATEGORIES = [
  ["pin_loaded_standard", "Pin Loaded (Standard)"],
  ["pin_loaded_leg_press", "Pin Loaded (Leg Press)"],
  ["pin_loaded_cable_art", "Pin Loaded (Cable Art / Premium)"],
  ["pin_loaded_entry", "Pin Loaded (Entry / 80 Athletics)"],
  ["plate_loaded_standard", "Plate Loaded (Standard)"],
  ["plate_loaded_leg_press", "Plate Loaded (Leg Press)"],
  ["smith", "Smith Machine"],
  ["single_tower", "Single Tower (Multi-Station)"],
  ["dap", "DAP (Dual Adjustable Pulley)"],
  ["multi_2", "2-Station Multi-Station"],
  ["multi_4", "4-Station Multi-Station"],
  ["multi_5", "5-Station Multi-Station"],
  ["multi_6", "6-Station Multi-Station"],
  ["multi_8", "8-Station Multi-Station"],
  ["bench_dumbbell_rack", "Benches & Dumbbell Racks"],
  ["olympic_bench", "Olympic Benches"],
  ["half_rack", "Half Racks"],
  ["power_rack", "Power Racks"],
  ["lifting_platform", "Lifting Platform"],
  ["dumbbell_kettlebell_pair", "Dumbbells & Kettlebells (per pair)"],
  ["weight_plate", "Weight Plates (per piece)"],
  ["rig_small", "Functional Rig / Queenax — Small"],
  ["rig_medium", "Functional Rig / Queenax — Medium"],
  ["rig_large", "Functional Rig / Queenax — Large"],
  ["other", "Other / Small Accessories (per piece)"],
] as const;

export type RateCategoryId = (typeof RATE_CATEGORIES)[number][0];

export type FloorTier = "ground" | "upper";

export type RatePair = { ground: number; upper: number };

export const DEFAULT_CATEGORY_RATES: Record<RateCategoryId, RatePair> = {
  pin_loaded_standard: { ground: 120, upper: 180 },
  pin_loaded_leg_press: { ground: 140, upper: 200 },
  pin_loaded_cable_art: { ground: 180, upper: 220 },
  pin_loaded_entry: { ground: 100, upper: 160 },
  plate_loaded_standard: { ground: 110, upper: 150 },
  plate_loaded_leg_press: { ground: 140, upper: 180 },
  smith: { ground: 145, upper: 180 },
  single_tower: { ground: 155, upper: 290 },
  dap: { ground: 290, upper: 450 },
  multi_2: { ground: 315, upper: 630 },
  multi_4: { ground: 490, upper: 1000 },
  multi_5: { ground: 540, upper: 1090 },
  multi_6: { ground: 630, upper: 1270 },
  multi_8: { ground: 810, upper: 1630 },
  bench_dumbbell_rack: { ground: 45, upper: 55 },
  olympic_bench: { ground: 55, upper: 65 },
  half_rack: { ground: 120, upper: 155 },
  power_rack: { ground: 145, upper: 180 },
  lifting_platform: { ground: 100, upper: 100 },
  dumbbell_kettlebell_pair: { ground: 4.5, upper: 8 },
  weight_plate: { ground: 2, upper: 3.5 },
  rig_small: { ground: 725, upper: 1050 },
  rig_medium: { ground: 1400, upper: 2000 },
  rig_large: { ground: 2220, upper: 2850 },
  other: { ground: 3.5, upper: 7 },
};

export const DEFAULT_RATE_CARD = {
  categories: DEFAULT_CATEGORY_RATES,
  travelFlat: 120,
  travelIncludedMiles: 75,
  travelPerMile: 1.5,
  hotelPerPersonNight: 90,
  hotelDriveHours: 3.5,
  hotelDayHours: 12,
  rigMaterials: 135,
  bolting: 0,
  roadFactor: 1.23,
  flooringPerTile: null as number | null,
};

export type RateCardConfig = typeof DEFAULT_RATE_CARD;

export type RateCardLineInput = {
  sku?: string | null;
  productName: string;
  category?: string | null;
  qty: number;
  uom?: string | null;
  billableUnits?: number | null;
};

export type ClassifiedInstallLine = {
  productName: string;
  sku: string | null;
  qty: number;
  categoryId: RateCategoryId | "flooring";
  category: string;
  unmapped: boolean;
  unitRate: number | null;
  lineTotal: number;
};

export type RateCardExtra = {
  id: "travel" | "hotel" | "rig_materials" | "bolting" | "flooring";
  label: string;
  amount: number;
};

export type FitKitQuote = {
  tier: FloorTier;
  lines: ClassifiedInstallLine[];
  groups: { categoryId: RateCategoryId; category: string; qty: number; unitRate: number; lineTotal: number; unmapped: boolean }[];
  extras: RateCardExtra[];
  unmapped: string[];
  miles: number | null;
  milesMethod: string;
  verifiedDistance: boolean;
  oneWayHours: number | null;
  hotelNights: number;
  crew: number;
  installDays: number;
  total: number;
};

const CATEGORY_LABEL = new Map(RATE_CATEGORIES.map(([id, label]) => [id, label]));
const CATEGORY_IDS = new Set<string>(RATE_CATEGORIES.map(([id]) => id));

function money(value: unknown, fallback: number) {
  const parsed = typeof value === "number" ? value : typeof value === "string" ? Number(value) : NaN;
  return Number.isFinite(parsed) && parsed >= 0 ? parsed : fallback;
}

export function rateCardConfig(stored: unknown): RateCardConfig {
  const row = stored && typeof stored === "object" ? stored as Record<string, unknown> : {};
  const categories = { ...DEFAULT_CATEGORY_RATES };
  const incoming = row.categories && typeof row.categories === "object" ? row.categories as Record<string, unknown> : {};
  for (const [id, fallback] of Object.entries(DEFAULT_CATEGORY_RATES) as [RateCategoryId, RatePair][]) {
    const pair = incoming[id];
    if (!pair || typeof pair !== "object") continue;
    const item = pair as Record<string, unknown>;
    categories[id] = {
      ground: money(item.ground, fallback.ground),
      upper: money(item.upper, fallback.upper),
    };
  }
  const perTile = row.flooringPerTile;
  return {
    categories,
    travelFlat: money(row.travelFlat, DEFAULT_RATE_CARD.travelFlat),
    travelIncludedMiles: money(row.travelIncludedMiles, DEFAULT_RATE_CARD.travelIncludedMiles),
    travelPerMile: money(row.travelPerMile, DEFAULT_RATE_CARD.travelPerMile),
    hotelPerPersonNight: money(row.hotelPerPersonNight, DEFAULT_RATE_CARD.hotelPerPersonNight),
    hotelDriveHours: money(row.hotelDriveHours, DEFAULT_RATE_CARD.hotelDriveHours),
    hotelDayHours: money(row.hotelDayHours, DEFAULT_RATE_CARD.hotelDayHours),
    rigMaterials: money(row.rigMaterials, DEFAULT_RATE_CARD.rigMaterials),
    bolting: money(row.bolting, DEFAULT_RATE_CARD.bolting),
    roadFactor: money(row.roadFactor, DEFAULT_RATE_CARD.roadFactor) || DEFAULT_RATE_CARD.roadFactor,
    flooringPerTile: perTile == null || perTile === "" ? null : money(perTile, 0),
  };
}

export function floorTier(answers: Pick<AccessAnswers, "groundFloor"> | null | undefined): FloorTier {
  return answers?.groundFloor === "no" ? "upper" : "ground";
}

function textOf(line: RateCardLineInput) {
  return `${line.sku ?? ""} ${line.productName} ${line.category ?? ""} ${line.uom ?? ""}`.toLowerCase();
}

export function isFlooringLine(line: RateCardLineInput) {
  const text = textOf(line);
  if (/\blifting platform\b/.test(text) && !/\bfloor/.test(text)) return false;
  return /\bfloor(?:ing)?\b|\brubber tile|\bgym tile|\binterlocking tile|\bmatting\b/.test(text);
}

/** Pairs already named as pairs stay as pairs. A loose dumbbell or kettlebell is one piece, so two make a pair. */
export function pairQuantity(line: Pick<RateCardLineInput, "sku" | "productName" | "uom" | "qty">) {
  const blob = `${line.sku ?? ""} ${line.productName} ${line.uom ?? ""}`;
  const counted = blob.match(/(\d+)\s*pairs?\b/i);
  const saysPair = /\bpairs?\b/i.test(blob) || /(?:^|[^A-Z])PR(?:[^A-Z]|$)/i.test(line.sku ?? "");
  if (counted && saysPair) return line.qty * Number(counted[1]);
  if (saysPair) return line.qty;
  return line.qty / 2;
}

function stationCount(text: string) {
  const match = text.match(/\b(\d+)\s*[- ]?stations?\b/);
  return match ? Number(match[1]) : null;
}

function rigSize(text: string): RateCategoryId | null {
  if (!/queenax|functional rig|\brig\b/.test(text)) return null;
  if (/\bsmall\b|\bcompact\b/.test(text)) return "rig_small";
  if (/\bmedium\b|\bmid\b/.test(text)) return "rig_medium";
  if (/\blarge\b|\bxl\b/.test(text)) return "rig_large";
  return null;
}

export function classifyRateLine(line: RateCardLineInput): { id: RateCategoryId | "flooring"; unmapped: boolean } {
  const text = textOf(line);
  if (isFlooringLine(line)) return { id: "flooring", unmapped: false };
  if (/\bdumbbell rack\b|\bkettlebell rack\b|\bvertical rack\b|\bdb rack\b|\bbench\b/.test(text) && /\brack\b/.test(text) && !/\bpower rack\b|\bhalf rack\b|\bsquat rack\b/.test(text)) {
    return { id: "bench_dumbbell_rack", unmapped: false };
  }
  const stations = stationCount(text);
  if (/\bdap\b|dual adjustable pulley/.test(text)) return { id: "dap", unmapped: false };
  if (/\bsingle tower\b|\b1[- ]station\b/.test(text)) return { id: "single_tower", unmapped: false };
  if (stations === 2) return { id: "multi_2", unmapped: false };
  if (stations === 4) return { id: "multi_4", unmapped: false };
  if (stations === 5) return { id: "multi_5", unmapped: false };
  if (stations === 6) return { id: "multi_6", unmapped: false };
  if (stations != null && stations >= 8) return { id: "multi_8", unmapped: false };
  if (stations === 1) return { id: "single_tower", unmapped: false };
  const rig = rigSize(text);
  if (/queenax|functional rig/.test(text)) return rig ? { id: rig, unmapped: false } : { id: "other", unmapped: true };
  if (/\bsmith\b/.test(text)) return { id: "smith", unmapped: false };
  if (/\bhalf rack\b/.test(text)) return { id: "half_rack", unmapped: false };
  if (/\bpower rack\b|\bsquat rack\b|\bpower cage\b/.test(text)) return { id: "power_rack", unmapped: false };
  if (/\bolympic bench\b/.test(text)) return { id: "olympic_bench", unmapped: false };
  if (/\bbench\b/.test(text)) return { id: "bench_dumbbell_rack", unmapped: false };
  if (/\blifting platform\b/.test(text)) return { id: "lifting_platform", unmapped: false };
  if (/\bdumbbell|\bkettlebell\b/.test(text)) return { id: "dumbbell_kettlebell_pair", unmapped: false };
  if (/\bbumper\b|\bweight plate\b|\bchange plate\b|\bolympic plate\b/.test(text) && !/plate[- ]?loaded/.test(text)) {
    return { id: "weight_plate", unmapped: false };
  }
  const pin = /pin[- ]?loaded|selectori[sz]ed/.test(text);
  const plate = /plate[- ]?loaded/.test(text);
  if (pin && /leg press/.test(text)) return { id: "pin_loaded_leg_press", unmapped: false };
  if (plate && /leg press/.test(text)) return { id: "plate_loaded_leg_press", unmapped: false };
  if (pin && /cable art|premium|80 athletics|entry/.test(text)) {
    if (/80 athletics|entry/.test(text)) return { id: "pin_loaded_entry", unmapped: false };
    return { id: "pin_loaded_cable_art", unmapped: false };
  }
  if (pin) return { id: "pin_loaded_standard", unmapped: false };
  if (/leg press/.test(text)) return { id: "plate_loaded_leg_press", unmapped: false };
  if (plate) return { id: "plate_loaded_standard", unmapped: false };
  if (/\bcollar\b|\bpower band\b|\bresistance band\b|\bmat\b|\brope\b|\bmedicine ball\b|\bslam ball\b|\bfoam roller\b|\bab wheel\b|\bbarbell\b|\bolympic bar\b/.test(text)) {
    return { id: "other", unmapped: false };
  }
  return { id: "other", unmapped: true };
}

export function hotelNights(input: {
  miles: number | null;
  oneWayHours: number | null;
  onSiteHours: number;
  installDays: number;
  localMaxMiles: number;
  driveHours: number;
  dayHours: number;
}) {
  const days = Math.max(1, Math.trunc(input.installDays) || 1);
  const local = input.miles != null && input.miles <= input.localMaxMiles;
  if (local || input.miles == null) return 0;
  if (days > 1) return days - 1;
  const drive = input.oneWayHours ?? 0;
  const doorToDoor = drive * 2 + Math.max(0, input.onSiteHours);
  if (drive > input.driveHours || doorToDoor > input.dayHours) return 1;
  return 0;
}

export function travelCharge(miles: number, config: Pick<RateCardConfig, "travelFlat" | "travelIncludedMiles" | "travelPerMile">) {
  const extra = Math.max(0, miles - config.travelIncludedMiles);
  return roundMoney(config.travelFlat + extra * config.travelPerMile);
}

function billableQty(line: RateCardLineInput, id: RateCategoryId | "flooring") {
  if (id === "dumbbell_kettlebell_pair") return pairQuantity(line);
  if (id === "flooring") return line.billableUnits ?? line.qty;
  return line.qty;
}

export function priceFitKit(input: {
  lines: RateCardLineInput[];
  tier: FloorTier;
  distance: DepotDistance;
  installDays: number;
  crew: number;
  onSiteHours?: number;
  localMaxMiles?: number;
  kitBolted?: boolean;
  flooringTiles?: number;
  flooringAmount?: number;
  config?: RateCardConfig;
}): FitKitQuote {
  const config = input.config ?? DEFAULT_RATE_CARD;
  const crew = Math.max(1, Math.trunc(input.crew) || 1);
  const classified = input.lines.map((line) => {
    const match = classifyRateLine(line);
    const qty = billableQty(line, match.id);
    if (match.id === "flooring") {
      return {
        productName: line.productName,
        sku: line.sku?.trim() || null,
        qty,
        categoryId: "flooring" as const,
        category: "Flooring",
        unmapped: false,
        unitRate: null,
        lineTotal: 0,
      };
    }
    const rate = config.categories[match.id][input.tier];
    return {
      productName: line.productName,
      sku: line.sku?.trim() || null,
      qty,
      categoryId: match.id,
      category: CATEGORY_LABEL.get(match.id) ?? "Other / Small Accessories (per piece)",
      unmapped: match.unmapped,
      unitRate: rate,
      lineTotal: roundMoney(qty * rate),
    };
  });
  const groups = new Map<RateCategoryId, FitKitQuote["groups"][number]>();
  let rigUnits = 0;
  for (const line of classified) {
    if (line.categoryId === "flooring") continue;
    if (line.categoryId === "rig_small" || line.categoryId === "rig_medium" || line.categoryId === "rig_large") rigUnits += line.qty;
    const current = groups.get(line.categoryId) ?? {
      categoryId: line.categoryId,
      category: line.category,
      qty: 0,
      unitRate: line.unitRate ?? 0,
      lineTotal: 0,
      unmapped: false,
    };
    current.qty = roundMoney(current.qty + line.qty);
    current.lineTotal = roundMoney(current.lineTotal + line.lineTotal);
    current.unmapped = current.unmapped || line.unmapped;
    groups.set(line.categoryId, current);
  }
  const hours = oneWayHours(input.distance);
  const nights = hotelNights({
    miles: input.distance.miles,
    oneWayHours: hours,
    onSiteHours: input.onSiteHours ?? 0,
    installDays: input.installDays,
    localMaxMiles: input.localMaxMiles ?? 30,
    driveHours: config.hotelDriveHours,
    dayHours: config.hotelDayHours,
  });
  const extras: RateCardExtra[] = [];
  if (input.distance.verified && input.distance.miles != null) {
    extras.push({
      id: "travel",
      label: input.distance.miles <= config.travelIncludedMiles
        ? `Travel · ${input.distance.miles} miles`
        : `Travel · ${input.distance.miles} miles`,
      amount: travelCharge(input.distance.miles, config),
    });
  }
  if (nights > 0) {
    extras.push({
      id: "hotel",
      label: `Hotel · ${crew} × ${nights} ${nights === 1 ? "night" : "nights"}`,
      amount: roundMoney(crew * nights * config.hotelPerPersonNight),
    });
  }
  if (rigUnits > 0 && config.rigMaterials > 0) {
    extras.push({
      id: "rig_materials",
      label: `Rig materials · ${rigUnits}`,
      amount: roundMoney(rigUnits * config.rigMaterials),
    });
  }
  if (input.kitBolted && config.bolting > 0) {
    extras.push({ id: "bolting", label: "Bolting", amount: roundMoney(config.bolting) });
  }
  const flooringAmount = roundMoney(input.flooringAmount ?? 0);
  if ((input.flooringTiles ?? 0) > 0 || flooringAmount > 0) {
    extras.push({
      id: "flooring",
      label: input.flooringTiles ? `Flooring · ${roundMoney(input.flooringTiles)} tiles` : "Flooring",
      amount: flooringAmount,
    });
  }
  const itemTotal = classified.reduce((sum, line) => sum + line.lineTotal, 0);
  const extraTotal = extras.reduce((sum, line) => sum + line.amount, 0);
  return {
    tier: input.tier,
    lines: classified,
    groups: [...groups.values()],
    extras,
    unmapped: classified.filter((line) => line.unmapped).map((line) => line.productName),
    miles: input.distance.miles,
    milesMethod: input.distance.method,
    verifiedDistance: input.distance.verified,
    oneWayHours: hours == null ? null : roundMoney(hours),
    hotelNights: nights,
    crew,
    installDays: Math.max(1, Math.trunc(input.installDays) || 1),
    total: roundMoney(itemTotal + extraTotal),
  };
}

export function isRateCategoryId(value: string): value is RateCategoryId {
  return CATEGORY_IDS.has(value);
}
