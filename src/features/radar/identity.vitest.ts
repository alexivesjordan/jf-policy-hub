import { describe, expect, it } from "vitest";
import { opportunityIdentity } from "@/features/radar/identity";

describe("opportunity identity", () => {
  it("uses the site instead of repeating the council", () => {
    const identity = opportunityIdentity({
      companyName: "Newark and Sherwood",
      buyer: "Newark and Sherwood",
      applicant: null,
      lpa: "Newark and Sherwood",
      place: "Newark and Sherwood",
      region: "Newark and Sherwood",
      siteAddress: "Reflective Fitness, Bowbridge Road, Newark",
      postcode: "NG24 1AA",
    });
    expect(identity.name).toBe("Reflective Fitness, Bowbridge Road, Newark");
    expect(identity.location).toBe("NG24 1AA");
    expect(identity.location).not.toContain("Newark and Sherwood");
    expect(`${identity.name} ${identity.location}`.match(/Newark and Sherwood/g)).toBeNull();
  });

  it("keeps a real applicant and does not repeat the place", () => {
    const identity = opportunityIdentity({
      companyName: "Example Leisure Ltd",
      buyer: "Example Leisure Ltd",
      applicant: "Example Leisure Ltd",
      lpa: "Kings Lynn",
      place: "School Road",
      region: "East of England",
      siteAddress: "School Road, King's Lynn",
      postcode: "PE31 8TE",
    });
    expect(identity.name).toBe("Example Leisure Ltd");
    expect(identity.location).toBe("School Road, East of England, PE31 8TE");
  });
});
