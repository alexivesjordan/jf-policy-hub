import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import type { PulseEmail } from "@/lib/email/send";
import { deliverNotices, noticesFor } from "@/lib/installs/notices";
import { ACCESS_COPY } from "@/lib/installs/access-form-answers";

const origin = "https://pulse.jordanfitness.com";
const installId = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";

const audience = {
  customerName: "Harbour Gym",
  siteAddress: "1 Harbour Road, King's Lynn",
  startOn: "2026-12-16",
  endOn: "2026-12-18",
  sales: { name: "Riley Hart", email: "riley.hart@example.com" },
  ops: [
    { name: "Alex Ives", email: "alex.ives@example.com" },
    { name: "Simon Darlow", email: "simon.darlow@example.com" },
    { name: "Alex Ives", email: "Alex.Ives@example.com" },
  ],
};

const answers = {
  groundFloor: true,
  dropZone: "Front car park",
  startAtEight: false,
  earliestStart: "09:30",
  roomClear: true,
  floorFinished: false,
  openingWidthMm: 1400,
};

describe("install notices", () => {
  it("emails the sales rep and each ops recipient when an install is booked", () => {
    const emails = noticesFor({ kind: "booked", installId, origin, audience });
    expect(emails.map((email) => email.to)).toEqual([
      "riley.hart@example.com",
      "alex.ives@example.com",
      "simon.darlow@example.com",
    ]);
    expect(emails.every((email) => email.subject === "Your install for Harbour Gym is now booked!")).toBe(true);
    const sales = emails.find((email) => email.template === "install_booked_sales");
    const ops = emails.filter((email) => email.template === "install_booked_ops");
    expect(sales?.html).toContain("Open install");
    expect(sales?.html).toContain(`https://pulse.jordanfitness.com/sales/installs/${installId}`);
    expect(sales?.html).toContain("#ce0037");
    expect(sales?.text).toContain("16 Dec 2026 to 18 Dec 2026");
    expect(sales?.text).toContain("1 Harbour Road, King's Lynn");
    expect(ops).toHaveLength(2);
    expect(ops.every((email) => email.html.includes(`/operations/installs/${installId}`))).toBe(true);
    expect(ops.some((email) => email.html.includes("/sales/installs/"))).toBe(false);
  });

  it("emails the same people when the access form is completed, with every answer", () => {
    const emails = noticesFor({
      kind: "access_completed",
      installId,
      origin,
      audience,
      answers,
      acceptedName: "Pat Example",
    });
    expect(emails.map((email) => `${email.template}:${email.to}`)).toEqual([
      "access_completed_sales:riley.hart@example.com",
      "access_completed_ops:alex.ives@example.com",
      "access_completed_ops:simon.darlow@example.com",
    ]);
    const sales = emails[0];
    expect(sales?.subject).toBe("Access form completed for Harbour Gym");
    expect(sales?.html).toContain("Open install");
    expect(sales?.html).toContain("Pat Example");
    expect(sales?.text).toContain(ACCESS_COPY.startAtEight);
    expect(sales?.text).toContain(ACCESS_COPY.earliestStart);
    expect(sales?.text).toContain(ACCESS_COPY.roomClear);
    expect(sales?.text).toContain(ACCESS_COPY.floorFinished);
    expect(sales?.text).toContain("09:30");
    expect(sales?.text).toContain("Front car park");
    expect(sales?.html).not.toContain("<script>");
  });

  it("keeps going when one send throws", async () => {
    const emails = noticesFor({ kind: "booked", installId, origin, audience });
    const seen: string[] = [];
    const results = await deliverNotices(emails, async (email: PulseEmail) => {
      seen.push(email.template);
      if (email.template === "install_booked_sales") throw new Error("mailbox rejected");
      return { status: "logged" as const };
    });
    expect(seen).toEqual(["install_booked_sales", "install_booked_ops", "install_booked_ops"]);
    expect(results.map((result) => result.status)).toEqual(["failed", "logged", "logged"]);
  });

  it("hooks the booked notice on the server booking action", () => {
    const source = readFileSync(new URL("../../../src/features/sales/install-actions.ts", import.meta.url), "utf8");
    expect(source).toContain("notifyInstallBooked(install.id)");
    const form = readFileSync(new URL("../../../src/features/operations/access-actions.ts", import.meta.url), "utf8");
    expect(form).toContain("notifyAccessCompleted");
    expect(form).toContain("firstSubmit");
  });
});
