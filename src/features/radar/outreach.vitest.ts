import { afterEach, describe, expect, it, vi } from "vitest";
import { fillTemplate, prepareLoggedOutreach } from "@/features/radar/outreach";

afterEach(() => {
  vi.restoreAllMocks();
});

describe("outreach log", () => {
  it("records a message without calling fetch", () => {
    const fetchSpy = vi.spyOn(globalThis, "fetch");
    const prepared = prepareLoggedOutreach({
      channel: "email",
      subject: " Fitness equipment ",
      body: "Hello,\n\nWe can help with the suite.\n",
    });
    const filled = fillTemplate("intro", { company: "North Norfolk", headline: "Fitness suite" });
    expect(prepared.ok).toBe(true);
    if (prepared.ok) {
      expect(prepared.log).toEqual({
        channel: "email",
        subject: "Fitness equipment",
        body: "Hello,\n\nWe can help with the suite.",
      });
    }
    expect(filled?.subject).toBe("Fitness equipment for North Norfolk");
    expect(filled?.body).toContain("Fitness suite");
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it("refuses an unknown channel and still does not call fetch", () => {
    const fetchSpy = vi.spyOn(globalThis, "fetch");
    expect(prepareLoggedOutreach({ channel: "sms", subject: "", body: "Hello" }).ok).toBe(false);
    expect(prepareLoggedOutreach({ channel: "call", subject: "", body: "   " }).ok).toBe(false);
    expect(fetchSpy).not.toHaveBeenCalled();
  });
});
