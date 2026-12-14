import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import { OpportunityList } from "@/components/radar/opportunity-list";
import type { ListQuery, ListRow } from "@/features/radar/list-params";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: () => undefined, refresh: () => undefined }),
}));

const LONG = `${"Full Planning Permission. Change of use of the existing Reflective Fitness gym to form an accessible dental practice at Bowbridge Road, Newark. ".repeat(3)}`.slice(0, 300);

const query: ListQuery = {
  q: "",
  page: 1,
  size: 20,
  sort: "score",
  dir: "desc",
  kind: [],
  projectStatus: [],
  priority: [],
  scoreMin: null,
  scoreMax: null,
  outreach: [],
  owner: [],
  contacts: "",
  region: [],
  discovered: "",
  discoveredFrom: "",
  discoveredTo: "",
  source: [],
  pipeline: "open",
  immediate: false,
  screen: "",
};

function row(): ListRow {
  return {
    id: "22222222-2222-4222-8222-222222222205",
    company_name: "Newark and Sherwood",
    headline: LONG,
    title: LONG,
    kind: "planning",
    place: "Newark and Sherwood",
    region: "Newark and Sherwood",
    score: 52,
    priority: "cold",
    priority_rank: 1,
    est_value_low: null,
    est_value_high: null,
    project_status: "planning_granted",
    project_status_rank: 30,
    timing_text: "Granted 2026-11-02",
    expected_date: null,
    outreach_status: "not_contacted",
    outreach_rank: 1,
    owner_id: null,
    owner_name: null,
    discovered_at: "2026-11-26T07:00:00.000Z",
    next_follow_up: null,
    status: "new",
    archived_at: null,
    source: "planit",
    contact_count: 0,
    search_text: LONG,
    postcode: "NG24 1AA",
    buyer: "Newark and Sherwood",
    lpa: "Newark and Sherwood",
    site_address: "Reflective Fitness, Bowbridge Road, Newark",
    applicant: null,
  };
}

describe("opportunity list columns", () => {
  it("keeps a 300-character headline inside the first column", () => {
    expect(LONG).toHaveLength(300);
    const html = renderToStaticMarkup(
      <OpportunityList
        query={query}
        rows={[row()]}
        total={1}
        page={1}
        pages={1}
        owners={[]}
        canEdit={false}
        viewCounts={{}}
        savedViews={[]}
      />,
    );
    expect(html).toContain("table-fixed");
    expect(html).toContain("max-w-0");
    expect(html).toContain("min-w-0");
    expect(html).toContain(`title="${LONG}"`);
    expect(html).toContain("line-clamp-2");
    expect(html).toContain("Reflective Fitness, Bowbridge Road, Newark");
    expect(html).not.toContain("Newark and Sherwood, Newark and Sherwood");
    for (const heading of ["Score", "Priority", "Est. value", "Status", "Timing", "Outreach", "Discovered", "Follow-up"]) {
      expect(html).toContain(heading);
    }
  });

  it("shows a short pre-market badge", () => {
    const html = renderToStaticMarkup(
      <OpportunityList
        query={query}
        rows={[{ ...row(), pre_market: true }]}
        total={1}
        page={1}
        pages={1}
        owners={[]}
        canEdit={false}
        viewCounts={{}}
        savedViews={[]}
      />,
    );
    expect(html).toContain("Pre-market");
    expect(html).toContain("hover-surface");
  });
});
