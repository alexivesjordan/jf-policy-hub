import { describe, expect, it } from "vitest";
import { accessEmailText } from "@/lib/installs/access-email-clipboard";

const TEMPLATE = `Good morning [Customer name],

I hope that you're well.

Ahead of your installation on [install date], please can you kindly complete and return the attached Install Access Form.

If you can kindly include the following information, and pictures / videos of the site for our Team.

• Is the installation on the ground floor? If it is on the first floor or above, please confirm the floor level, the number of stairs or steps involved, and include photos where possible.
• Is parking available on site? If so, approximately how far is it from the access point? Please also let me know whether parking is paid and if there are any access restrictions, such as one-way roads or height restrictions.
• Is the main access point a single door, double door, or fire exit?
• Does any of the equipment need to be bolted to the floor or walls?
• Are there any additional site restrictions or requirements that we should be aware of, such as timed access, health, and safety requirements, or booking procedures?

I look forward to hearing from you.

Kind regards,
[Rep name]`;

describe("access email clipboard", () => {
  it("copies the template with placeholders when nothing is known", () => {
    expect(accessEmailText({})).toBe(TEMPLATE);
  });

  it("fills the customer's first name, the install date, and the rep's display name", () => {
    const text = accessEmailText({
      customerName: "Sam Jones",
      installDate: "2026-12-18",
      repName: "Alex Ives",
    });
    expect(text.startsWith("Good morning Sam,")).toBe(true);
    expect(text).toContain("Ahead of your installation on 18 December 2026,");
    expect(text.endsWith("Kind regards,\nAlex Ives")).toBe(true);
    expect(text).not.toContain("[Customer name]");
    expect(text).not.toContain("[install date]");
    expect(text).not.toContain("[Rep name]");
    expect(text).toContain("Good morning");
  });

  it("keeps a placeholder when only some of the names are known", () => {
    const text = accessEmailText({ customerName: "Sam Jones", repName: "  " });
    expect(text.startsWith("Good morning Sam,")).toBe(true);
    expect(text).toContain("[install date]");
    expect(text.endsWith("[Rep name]")).toBe(true);
  });

  it("asks whether equipment needs bolting, just before the catch-all", () => {
    const bolt = "• Does any of the equipment need to be bolted to the floor or walls?";
    const catchAll =
      "• Are there any additional site restrictions or requirements that we should be aware of, such as timed access, health, and safety requirements, or booking procedures?";
    for (const text of [
      accessEmailText({}),
      accessEmailText({ customerName: "Sam Jones", installDate: "2026-12-18", repName: "Alex Ives" }),
    ]) {
      const lines = text.split("\n");
      const boltAt = lines.indexOf(bolt);
      expect(boltAt).toBeGreaterThan(0);
      expect(lines[boltAt - 1]).toBe("• Is the main access point a single door, double door, or fire exit?");
      expect(lines[boltAt + 1]).toBe(catchAll);
    }
  });
});
