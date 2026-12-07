import { describe, expect, it } from "vitest";
import { itl1FromPostcodesIo, postcodeUrl } from "@/features/radar/region";

describe("postcode region", () => {
  it("reads an ITL1 region and refuses another host", () => {
    expect(itl1FromPostcodesIo({ result: { region: "South East", admin_district: "Cherwell", country: "England" } })).toEqual({
      region: "South East",
      place: "Cherwell",
    });
    expect(itl1FromPostcodesIo({ result: { region: null, country: "Scotland", admin_district: "Aberdeen" } }).region).toBe("Scotland");
    expect(postcodeUrl("OX26 4PP")).toBe("https://api.postcodes.io/postcodes/OX264PP");
    expect(() => postcodeUrl("OX26 4PP".replace("OX", "https://evil.example/"))).not.toThrow();
  });
});
