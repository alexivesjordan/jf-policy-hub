import { describe, expect, it } from "vitest";
import { conversionRoute, firstShopStage, nextStage, stagesForCategory } from "./routing";

describe("quote to job routing", () => {
  it("sends fabrication-only jobs to Fabrication WIP", () => {
    expect(conversionRoute("fabrication")).toMatchObject({ pipeline: "fabrication", skipFabrication: false });
    expect(firstShopStage("fabrication")).toBe("fabrication");
    expect(stagesForCategory("fabrication")).not.toContain("coating");
    expect(nextStage("fabrication", "fabrication")).toBe("handover_area");
  });

  it("sends powder-coating-only jobs straight to Powder Coating WIP", () => {
    expect(conversionRoute("coating")).toMatchObject({ pipeline: "coating", skipFabrication: true });
    expect(firstShopStage("coating")).toBe("coating");
    expect(stagesForCategory("coating")).not.toContain("fabrication");
  });

  it("sends combined jobs through Fabrication then Powder Coating", () => {
    expect(conversionRoute("fabrication_coating")).toMatchObject({ thenCoating: true });
    expect(nextStage("fabrication_coating", "fabrication")).toBe("coating");
    expect(nextStage("fabrication_coating", "coating")).toBe("handover_area");
  });
});
