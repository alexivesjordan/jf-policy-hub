import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { addressUsedNote } from "@/lib/quotes/address-used";
import { extractCin7CorePdf, parseCin7CoreQuote } from "@/lib/quotes/parse-cin7-core";
import { estimateMilesFromKingsLynn } from "@/lib/pricer/postcode";

const fixture = path.join(process.cwd(), "src/lib/quotes/fixtures/cin7-sale-SO-00189.pdf");

describe("SO-00189 sale order PDF", () => {
  it("reads the delivery postcode and leaves the customer, depot, and notes postcodes", async () => {
    const bytes = new Uint8Array(readFileSync(fixture));
    const { quote, text } = await extractCin7CorePdf(bytes);
    const fromLayout = parseCin7CoreQuote(text);

    expect(quote.quoteNumber).toBe("SO-00189");
    expect(quote.customerName).toBe("Life Fitness UK");
    expect(quote.postcode).toBe("HU12 8QN");
    expect(fromLayout.postcode).toBe("HU12 8QN");
    expect(quote.siteAddress).toContain("Peak Health & Fitness - Ryehill");
    expect(quote.siteAddress).toContain("Hedon");
    expect(quote.siteAddress).toContain("Hull Rd");
    const shown = `${quote.siteAddress ?? ""} ${quote.postcode ?? ""}`;
    expect(shown).not.toMatch(/CB7 4UB/);
    expect(shown).not.toMatch(/PE30 4JJ/);
    expect(shown).not.toMatch(/HU12 9NN/);
    expect(shown).not.toMatch(/Queen Adelaide/);
    expect(shown).not.toMatch(/Oldmedow/);

    expect(addressUsedNote({ source: "delivery", postcode: quote.postcode ?? "", address: quote.siteAddress })).toBe(
      "Delivery address · HU12 8QN · Paul Crouch, Peak Health & Fitness - Ryehill, 2nd Floor, St Augustines Park, Hull Rd, Hedon, Hull",
    );
    const hull = estimateMilesFromKingsLynn("HU12 8QN");
    expect(hull.verified).toBe(true);
    expect(hull.miles).toBeGreaterThan(70);
    expect(hull.miles).toBeLessThan(140);
    expect(hull.method).not.toContain("120 miles");
  });
});
