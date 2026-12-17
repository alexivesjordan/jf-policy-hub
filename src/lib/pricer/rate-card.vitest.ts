import { describe, expect, it } from "vitest";
import { estimateMilesFromKingsLynn } from "@/lib/pricer/postcode";
import { UK_AREA_COORDINATES } from "@/lib/pricer/postcode-areas";
import { regionForPostcode } from "@/lib/pricer/regions";
import {
  classifyRateLine,
  hotelNights,
  pairQuantity,
  priceFitKit,
  travelCharge,
} from "@/lib/pricer/rate-card";
import { resolveDepotDistance } from "@/lib/pricer/distance";
import { buildSubcontractorDraft } from "@/lib/subcontractors/draft";
import type { AccessAnswers } from "@/lib/installs/access-answers";

describe("FitKit rate card", () => {
  it("prices Nik's Romsey ground-floor quote from the road distance, not 120 miles", () => {
    const distance = estimateMilesFromKingsLynn("SO51 8PJ");
    expect(distance.verified).toBe(true);
    expect(distance.miles).toBeGreaterThan(170);
    expect(distance.miles).toBeLessThan(195);
    expect(distance.method).not.toContain("120 miles");
    const quote = priceFitKit({
      lines: [
        { sku: "JF-DBR-V", productName: "Vertical dumbbell rack", qty: 6 },
        { sku: "JLC-HEX-PR", productName: "Hex rubber dumbbell pair", qty: 60 },
        { sku: "JF-BP-10", productName: "10kg bumper plate", qty: 114 },
        { sku: "JF-COL", productName: "Collar", qty: 45 },
      ],
      tier: "ground",
      distance,
      installDays: 1,
      crew: 2,
      onSiteHours: 4,
      localMaxMiles: 30,
    });
    expect(quote.hotelNights).toBe(1);
    expect(quote.extras.find((line) => line.id === "hotel")?.amount).toBe(180);
    expect(quote.extras.find((line) => line.id === "travel")?.amount).toBeGreaterThan(120);
    expect(quote.unmapped).toEqual([]);
    expect(quote.total).toBeGreaterThanOrEqual(1200);
    expect(quote.total).toBeLessThanOrEqual(1400);
  });

  it("uses the upper rate from the first floor upwards and flags an unmapped line", () => {
    const ground = priceFitKit({
      lines: [{ productName: "Pin loaded chest press", qty: 1 }],
      tier: "ground",
      distance: { miles: 10, minutes: null, method: "test", speedMph: 42, verified: true },
      installDays: 1,
      crew: 2,
    });
    const upper = priceFitKit({
      lines: [
        { productName: "Pin loaded chest press", qty: 1 },
        { productName: "Mystery console", qty: 2 },
      ],
      tier: "upper",
      distance: { miles: 10, minutes: null, method: "test", speedMph: 42, verified: true },
      installDays: 1,
      crew: 2,
    });
    expect(ground.groups[0]?.lineTotal).toBe(120);
    expect(upper.groups.find((group) => group.categoryId === "pin_loaded_standard")?.lineTotal).toBe(180);
    expect(upper.groups.find((group) => group.categoryId === "pin_loaded_standard")?.lineTotal).toBe(180);
    expect(upper.unmapped).toEqual(["Mystery console"]);
    expect(upper.groups.find((group) => group.unmapped)?.lineTotal).toBe(14);
    expect(upper.hotelNights).toBe(0);
  });

  it("counts dumbbell pairs once and adds rig materials", () => {
    expect(pairQuantity({ sku: "HEX-10", productName: "Hex dumbbell 10kg", qty: 20 })).toBe(10);
    expect(pairQuantity({ sku: "HEX-PR", productName: "Hex dumbbell pair", qty: 20 })).toBe(20);
    expect(pairQuantity({ sku: "SET", productName: "Hex Dumbbell Set (10 Pairs, 1kg increments)", qty: 1 })).toBe(10);
    expect(classifyRateLine({ productName: "Vertical dumbbell rack", qty: 1 }).id).toBe("bench_dumbbell_rack");
    expect(classifyRateLine({ productName: "Queenax functional rig large", qty: 1 }).id).toBe("rig_large");
    expect(classifyRateLine({ productName: "Queenax", qty: 1 })).toMatchObject({ id: "other", unmapped: true });
    const quote = priceFitKit({
      lines: [{ productName: "Queenax functional rig small", qty: 2 }],
      tier: "ground",
      distance: { miles: 20, minutes: null, method: "test", speedMph: 42, verified: true },
      installDays: 1,
      crew: 2,
    });
    expect(quote.extras.find((line) => line.id === "rig_materials")?.amount).toBe(270);
    expect(quote.groups[0]?.lineTotal).toBe(1450);
  });

  it("gives a one-day distant job a hotel night and a multi-day job the nights between days", () => {
    expect(hotelNights({ miles: 181, oneWayHours: 4.3, onSiteHours: 4, installDays: 1, localMaxMiles: 30, driveHours: 3.5, dayHours: 12 })).toBe(1);
    expect(hotelNights({ miles: 181, oneWayHours: 4.3, onSiteHours: 4, installDays: 3, localMaxMiles: 30, driveHours: 3.5, dayHours: 12 })).toBe(2);
    expect(hotelNights({ miles: 12, oneWayHours: 0.4, onSiteHours: 6, installDays: 1, localMaxMiles: 30, driveHours: 3.5, dayHours: 12 })).toBe(0);
    expect(travelCharge(75, { travelFlat: 120, travelIncludedMiles: 75, travelPerMile: 1.5 })).toBe(120);
    expect(travelCharge(181, { travelFlat: 120, travelIncludedMiles: 75, travelPerMile: 1.5 })).toBe(279);
  });

  it("leaves an invalid postcode unverified", () => {
    const distance = estimateMilesFromKingsLynn("NOT A POSTCODE");
    expect(distance.verified).toBe(false);
    expect(distance.miles).toBeNull();
    expect(distance.method).toContain("Unverified");
    const quote = priceFitKit({
      lines: [{ productName: "Power rack", qty: 1 }],
      tier: "ground",
      distance,
      installDays: 1,
      crew: 2,
    });
    expect(quote.verifiedDistance).toBe(false);
    expect(quote.extras.some((line) => line.id === "travel")).toBe(false);
    expect(quote.total).toBe(145);
  });
});

describe("postcode coverage", () => {
  it("gives every UK area a coordinate and a region, and keeps the Ipswich worked example", () => {
    expect(Object.keys(UK_AREA_COORDINATES)).toHaveLength(124);
    for (const area of Object.keys(UK_AREA_COORDINATES)) {
      const sample = area.length === 1 ? `${area}1 1AA` : `${area}1A 1AA`;
      const region = regionForPostcode(sample);
      expect(region, area).not.toBe("");
      const distance = estimateMilesFromKingsLynn(sample);
      expect(distance.verified, area).toBe(true);
      expect(distance.miles, area).not.toBeNull();
      expect(distance.method, area).not.toContain("120 miles");
    }
    expect(estimateMilesFromKingsLynn("IP1 4NJ")).toMatchObject({ miles: 63.9, speedMph: 35, verified: true });
    expect(estimateMilesFromKingsLynn("D02 AF30").verified).toBe(true);
    expect(estimateMilesFromKingsLynn("D02 AF30").miles).toBeGreaterThan(200);
  });

  it("reads a live OSRM route and keeps the area table when the router fails", async () => {
    const fetchImpl = (async (url: string | URL | Request) => {
      const href = String(url);
      if (href.includes("postcodes.io")) {
        return new Response(JSON.stringify({ result: { latitude: 50.987481, longitude: -1.498602 } }), { status: 200 });
      }
      return new Response(JSON.stringify({ routes: [{ distance: 290570.6, duration: 12917.7 }] }), { status: 200 });
    }) as typeof fetch;
    const live = await resolveDepotDistance("SO51 8PJ", { live: true, fetchImpl });
    expect(live.miles).toBe(180.6);
    expect(live.method).toContain("OSRM");
    const offline = await resolveDepotDistance("SO51 8PJ", {
      live: true,
      fetchImpl: (async () => new Response("no", { status: 500 })) as typeof fetch,
    });
    expect(offline.verified).toBe(true);
    expect(offline.miles).toBeGreaterThan(170);
  });
});

describe("subcontractor access block", () => {
  it("puts the site access answers in the email", () => {
    const access: AccessAnswers = {
      groundFloor: "no",
      floorLevel: 2,
      steps: 18,
      equipmentLift: "no",
      parking: "yes",
      distance: "40",
      paid: "yes",
      parkingNotes: "Pay and display",
      accessPoint: "double_door",
      kitBolted: "yes",
      otherMode: "text",
      otherText: "Loading from the lane at the rear.",
    };
    const draft = buildSubcontractorDraft({
      postcode: "EH1 1YZ",
      lines: [{ qty: 2, description: "Power rack" }],
      weightKg: 280,
      access,
      repFirstName: "Nik",
    });
    expect(draft.text).toContain("Site access");
    expect(draft.text).toContain("Floor: 2");
    expect(draft.text).toContain("Steps: 18");
    expect(draft.text).toContain("Lift suitable for equipment: No");
    expect(draft.text).toContain("Parking: Paid");
    expect(draft.text).toContain("Door: Double door");
    expect(draft.text).toContain("Bolting: Yes");
    expect(draft.text).toContain("Loading from the lane at the rear.");
  });
});
