import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { PeopleCalendar } from "@/components/people/team-calendar";
import { sampleTeamGrid } from "@/lib/hr/team-grid";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: () => undefined, refresh: () => undefined }),
}));

describe("team calendar", () => {
  it("renders the December grid, layer letters, and no unbuilt toggles", () => {
    const html = renderToStaticMarkup(
      <PeopleCalendar view="team" anchor="2026-12-17" today="2026-12-17" items={[]} grid={sampleTeamGrid()} />,
    );
    expect(html).toContain("Avery Quinn");
    expect(html).toContain("Only my approvees");
    expect(html).toContain("data-layer=\"holiday\"");
    expect(html).toContain("data-layer=\"leave_request\"");
    expect(html).toContain("data-layer=\"sickness_open\"");
    expect(html).toContain("data-legend=\"sickness_closed\"");
    expect(html).toContain("data-legend=\"blackout_company\"");
    expect(html).toContain("Peak install season");
    expect(html).toContain(">Team<");
    expect(html).not.toContain("One to one");
    expect(html).not.toContain("Training");
    expect(html).toContain("href=\"/people/time-off?request=span-holiday\"");
    expect(html).not.toContain("private");
  });

  it("falls back to a per-person list in the same markup", () => {
    const html = renderToStaticMarkup(
      <PeopleCalendar view="team" anchor="2026-12-17" today="2026-12-17" items={[]} grid={sampleTeamGrid()} />,
    );
    expect(html).toContain("md:hidden");
    expect(html).toContain("Sickness closed");
    expect(html).toContain("Warehouse count");
  });
});
