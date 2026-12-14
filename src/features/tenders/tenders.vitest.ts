import { describe, expect, it } from "vitest";
import { tendersToCsv } from "@/features/tenders/csv";
import { displayLibraryStatus, matchPolicy, safeStorageName } from "@/features/tenders/library";
import { deadlineBadge, dueTenderReminders } from "@/features/tenders/reminders";
import { buildTimeline, datesFromOcds, manualNotice, noticeFromRadar } from "@/features/tenders/timeline";
import { zipStore } from "@/features/tenders/zip";

const today = "2026-12-14";

describe("tender reminders and library status", () => {
  it("reminds the assignee 7 days and 2 days before an open deadline", () => {
    const base = {
      stage: "to_bid",
      assigneeId: "user-1",
      submissionDeadline: "2026-12-20",
      already: [] as Array<"deadline_7" | "deadline_2">,
      today,
    };
    expect(dueTenderReminders(base)).toEqual(["deadline_7"]);
    expect(dueTenderReminders({ ...base, submissionDeadline: "2026-12-16" })).toEqual(["deadline_2"]);
    expect(dueTenderReminders({ ...base, already: ["deadline_7"] })).toEqual([]);
    expect(dueTenderReminders({ ...base, stage: "won" })).toEqual([]);
    expect(dueTenderReminders({ ...base, assigneeId: null })).toEqual([]);
    expect(deadlineBadge("to_qualify", "2026-12-10", today)).toBe("overdue");
    expect(deadlineBadge("to_qualify", "2026-12-18", today)).toBe("due_soon");
    expect(deadlineBadge("won", "2026-12-18", today)).toBeNull();
  });

  it("derives Expiring inside 30 days and matches Policy Hub titles without copying them", () => {
    expect(displayLibraryStatus("current", "2027-01-10", today)).toBe("expiring");
    expect(displayLibraryStatus("current", "2026-12-01", today)).toBe("expiring");
    expect(displayLibraryStatus("current", "2027-02-01", today)).toBe("current");
    expect(displayLibraryStatus("draft", "2026-12-20", today)).toBe("draft");
    const policies = [
      { id: "hs", title: "Health & Safety Policy Statement", status: "draft" },
      { id: "fire", title: "Fire Safety", status: "draft" },
      { id: "dp", title: "Data Protection (Employees)", status: "draft" },
      { id: "gr", title: "Grievance", status: "draft" },
    ];
    expect(matchPolicy("health-safety", policies)?.id).toBe("hs");
    expect(matchPolicy("data-protection", policies)?.id).toBe("dp");
    expect(matchPolicy("complaints", policies)).toBeNull();
    expect(matchPolicy("environment", policies)).toBeNull();
    expect(safeStorageName("../EL certificate (2026).pdf")).toBe("EL-certificate-2026.pdf");
  });
});

describe("procurement timeline", () => {
  it("uses only dates stored on a Radar notice", () => {
    const raw = {
      tag: ["tender"],
      date: "2026-02-05T09:00:00Z",
      tender: {
        tenderPeriod: { endDate: "2026-02-19T12:00:00Z" },
        awardPeriod: { startDate: "2026-09-18" },
        enquiryPeriod: { endDate: "2026-02-12" },
      },
    };
    const notice = noticeFromRadar({
      title: "Gym equipment",
      url: "https://www.find-tender.service.gov.uk/Notice/1",
      publishedAt: "2026-02-05T09:00:00Z",
      deadline: "2026-02-19T12:00:00Z",
      expectedAwardDate: "2026-09-18",
      raw,
      current: true,
    });
    const steps = buildTimeline([notice], today);
    expect(steps.map((step) => step.title)).toEqual(["Closed tender", "Awarded contract"]);
    expect(steps[0]?.facts.map((fact) => fact.label)).toEqual(["Published", "Clarification", "Close"]);
    expect(steps[1]?.facts.map((fact) => [fact.label, fact.date])).toEqual([["Award", "2026-09-18"]]);
    expect(steps.some((step) => step.title === "Pipeline notice")).toBe(false);
  });

  it("does not invent contract dates when the notice has none", () => {
    expect(datesFromOcds({ tag: ["tender"], tender: { tenderPeriod: { endDate: "2026-05-01" } } })).toMatchObject({
      start: null,
      expiry: null,
      clarification: null,
    });
    expect(datesFromOcds({ truncated: true }).tags).toEqual([]);
  });

  it("shows a manual timeline from the dates entered, with relative start and expiry", () => {
    const steps = buildTimeline([
      manualNotice({
        name: "Loughborough gym",
        href: null,
        clarification: "2026-12-20",
        submission: "2026-12-27",
        award: "2027-03-01",
        start: "2027-07-01",
        expiry: "2029-07-01",
      }),
    ], today);
    const award = steps.find((step) => step.tone === "award");
    expect(steps[0]?.title).toBe("Open tender");
    expect(award?.facts.map((fact) => fact.relative)).toEqual([null, "in 7 months", "in 3 years"]);
  });

  it("keeps a pipeline notice separate when that tag is stored", () => {
    const steps = buildTimeline([
      {
        title: "Prior information",
        href: null,
        tags: ["planning"],
        published: "2026-02-05",
        clarification: null,
        close: "2026-02-19",
        award: null,
        start: null,
        expiry: null,
        current: false,
      },
      {
        title: "Invitation",
        href: "https://www.find-tender.service.gov.uk/Notice/2",
        tags: ["tender"],
        published: "2026-09-18",
        clarification: "2026-10-09",
        close: "2026-10-16",
        award: null,
        start: null,
        expiry: null,
        current: true,
      },
    ], today);
    expect(steps.map((step) => step.title)).toEqual(["Pipeline notice", "Closed tender"]);
    expect(steps[0]?.facts.map((fact) => fact.label)).toEqual(["Published", "Latest notice", "Deadline"]);
    expect(steps[0]?.facts[1]?.date).toBe("2026-09-18");
    expect(steps[1]?.current).toBe(true);
  });
});

describe("tender export", () => {
  it("quotes commas in the CSV", () => {
    const csv = tendersToCsv([{
      name: "Gym, kit",
      buyer: "Council",
      stage: "To bid",
      assignee: "",
      value: "£10,000",
      submissionDeadline: "27 Dec 2026",
      clarificationDeadline: "",
      awardDate: "",
      updated: "14 Dec 2026",
      source: "Manual",
      outcome: "Line one\nLine two",
    }]);
    expect(csv.startsWith("\uFEFFTender name,")).toBe(true);
    expect(csv).toContain('"Gym, kit"');
    expect(csv).toContain('"Line one\nLine two"');
  });

  it("stores a file in a zip that unzips", () => {
    const packed = zipStore([{ name: "Policies/Health & Safety.txt", data: new TextEncoder().encode("policy") }]);
    expect(packed[0]).toBe(0x50);
    const name = "Policies/Health & Safety.txt";
    const start = 30 + new TextEncoder().encode(name).length;
    expect(new TextDecoder().decode(packed.slice(start, start + 6))).toBe("policy");
  });
});
