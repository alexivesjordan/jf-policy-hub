import { describe, expect, it } from "vitest";
import { applyListQuery, nextSort, parseListQuery, type ListRow } from "@/features/radar/list-params";

function row(overrides: Partial<ListRow> = {}): ListRow {
  return {
    id: "00000000-0000-4000-8000-000000000001",
    company_name: "Alpha Gyms",
    headline: "New site",
    title: "New site",
    kind: "new_opening",
    place: "Bicester",
    region: "South East",
    score: 88,
    priority: "hot",
    priority_rank: 3,
    est_value_low: 40000,
    est_value_high: 120000,
    project_status: "fit_out",
    project_status_rank: 50,
    timing_text: "Opens Feb 2027",
    expected_date: "2027-02-01",
    outreach_status: "not_contacted",
    outreach_rank: 1,
    owner_id: null,
    owner_name: null,
    discovered_at: "2026-11-03T00:00:00.000Z",
    next_follow_up: null,
    status: "new",
    archived_at: null,
    source: "planit",
    contact_count: 1,
    search_text: "Alpha Gyms New site Bicester",
    postcode: "OX26 4PP",
    buyer: "Alpha Gyms",
    lpa: null,
    ...overrides,
  };
}

describe("radar list query", () => {
  it("sorts company A to Z on the first click and score high to low", () => {
    const current = parseListQuery({ sort: "discovered_at" }, null);
    expect(nextSort(current, "company_name")).toMatchObject({ sort: "company_name", dir: "asc", page: 1 });
    expect(nextSort(current, "score")).toMatchObject({ sort: "score", dir: "desc" });
    expect(nextSort({ ...current, sort: "score", dir: "desc" }, "score").dir).toBe("asc");
  });

  it("puts nulls last and keeps the page inside the result", () => {
    const rows = [
      row({ id: "b", company_name: "Beta", score: 10, est_value_high: null }),
      row({ id: "a", company_name: "Alpha", score: 90, est_value_high: 1000 }),
    ];
    const byValue = applyListQuery(rows, { ...parseListQuery({}, null), sort: "est_value_high", dir: "desc", size: 20, page: 9 });
    expect(byValue.page).toBe(1);
    expect(byValue.rows.map((item) => item.id)).toEqual(["a", "b"]);
  });

  it("filters open hot rows and ignores an unknown sort", () => {
    const dismissed = row({ id: "d", status: "dismissed", priority: "hot", score: 90 });
    const cold = row({ id: "c", priority: "cold", priority_rank: 1, score: 10 });
    const query = parseListQuery({ priority: "hot", sort: "nope" }, null);
    const result = applyListQuery([dismissed, cold, row()], query);
    expect(query.sort).toBe("score");
    expect(result.rows.map((item) => item.id)).toEqual(["00000000-0000-4000-8000-000000000001"]);
  });

  it("hides an AI rejection until the AI rejected filter is on", () => {
    const kept = row({ id: "kept", screen_status: "relevant" });
    const hidden = row({ id: "hidden", screen_status: "rejected", screen_reason: "Garage gym.", score: 70 });
    const restored = row({ id: "restored", screen_status: "rejected", screen_override: "restored", score: 40 });
    const open = applyListQuery([kept, hidden, restored], parseListQuery({}, null));
    expect(open.rows.map((item) => item.id)).toEqual(["kept", "restored"]);
    const rejected = applyListQuery([kept, hidden, restored], parseListQuery({ screen: "rejected" }, null));
    expect(rejected.rows.map((item) => item.id)).toEqual(["hidden"]);
  });
});
