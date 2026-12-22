import type { SupabaseClient } from "@supabase/supabase-js";
import { effortRowForSku, priceInstall } from "@/lib/pricer/engine";
import { estimateMilesFromKingsLynn } from "@/lib/pricer/postcode";
import { priceFitKit } from "@/lib/pricer/rate-card";
import { buildDemoSchedule } from "@/lib/pulse/schedule-demo";
import { fixtureSubcontractorRpc } from "@/lib/subcontractors/fixture-board";

const USER_ID = "00000000-0000-4000-8000-000000000001";
const LONG_PLANNING = "Full Planning Permission. Change of use of the existing Reflective Fitness gym to form an accessible dental practice at Bowbridge Road, Newark. The proposal removes the fitness use and fits out a dental surgery, waiting room and accessible entrance. No gym equipment is retained. The existing gym floor, studio and changing rooms go.";
const radarOpportunities: Record<string, unknown>[] = [
  {
    id: "22222222-2222-4222-8222-222222222201",
    source: "find-a-tender",
    title: "Supply and installation of fitness equipment",
    buyer: "North Norfolk District Council",
    value_amount: 65000,
    value_currency: "GBP",
    deadline: "2026-12-18T12:00:00.000Z",
    expected_award_date: "2027-02-02",
    cpv_codes: ["37420000"],
    region: "East of England",
    url: "https://www.find-tender.service.gov.uk/Notice/000111-2026",
    score: 92,
    match_reasons: ["Keyword: fitness", "Keyword: leisure centre", "CPV 3742", "Value in Core supply"],
    status: "new",
    dismiss_reason: null,
    owner_id: "",
    company_id: "33333333-3333-4333-8333-333333333301",
    headline: "Supply and installation of fitness equipment",
    place: "North Walsham",
    kind: "tender",
    project_status: "tendering",
    expected_date: "2026-12-18",
    timing_text: "Deadline 18 Dec 2026",
    est_value_low: 65000,
    est_value_high: 65000,
    value_basis: "Notice value",
    score_version: "rules-v2",
    score_factors: [
      { key: "status", label: "Project status", points: 20, reason: "Tendering" },
      { key: "urgency", label: "Urgency", points: 20, reason: "Deadline within 90 days" },
      { key: "size", label: "Size", points: 20, reason: "£65,000" },
      { key: "fit", label: "Customer fit", points: 15, reason: "Public sector" },
      { key: "source", label: "Source confidence", points: 10, reason: "Official notice" },
      { key: "decision", label: "Decision-maker", points: 7, reason: "Named contact" },
    ],
    outreach_status: "not_contacted",
    next_follow_up: "2026-12-16",
    sales_notes: "Ask about the sports hall layout.",
    last_verified_at: "2026-10-01T09:00:00.000Z",
    scope_summary: "Supply and installation of fitness equipment for the leisure centre.",
    description: "The council is buying a fitness suite.",
    discovered_at: "2026-11-26T06:15:00.000Z",
    facility_types: ["Leisure centre"],
    updated_at: "2026-11-26T06:15:00.000Z",
    pre_market: true,
  },
  {
    id: "22222222-2222-4222-8222-222222222202",
    source: "contracts-finder",
    title: "Gym equipment for a school sports hall",
    buyer: "Example Academy Trust",
    value_amount: 28000,
    value_currency: "GBP",
    deadline: "2026-12-12T17:00:00.000Z",
    expected_award_date: null,
    cpv_codes: ["37440000"],
    region: "London",
    url: "https://www.contractsfinder.service.gov.uk/Notice/example-school",
    score: 70,
    match_reasons: ["Keyword: gym", "CPV 3744"],
    status: "new",
    dismiss_reason: null,
    owner_id: USER_ID,
    updated_at: "2026-11-26T06:15:00.000Z",
  },
  {
    id: "22222222-2222-4222-8222-222222222203",
    source: "find-a-tender",
    title: "Cleaning contract for a leisure centre",
    buyer: "Example Borough Council",
    value_amount: 120000,
    value_currency: "GBP",
    deadline: "2026-12-01T12:00:00.000Z",
    expected_award_date: null,
    cpv_codes: ["90910000"],
    region: "North West",
    url: "https://www.find-tender.service.gov.uk/Notice/000333-2026",
    score: 22,
    match_reasons: ["Keyword: leisure centre"],
    status: "dismissed",
        dismiss_reason: "Cleaning only. No equipment.",
        owner_id: "",
        updated_at: "2026-11-25T09:00:00.000Z",
      },
      {
        id: "22222222-2222-4222-8222-222222222204",
        source: "planit",
        opportunity_type: "planning",
        title: "Erection of a leisure centre with a fitness suite",
        buyer: "Example Leisure Ltd",
        value_amount: null,
        value_currency: null,
        deadline: null,
        expected_award_date: null,
        decision_status: "Permitted",
        decision_date: "2026-09-04",
        cpv_codes: [],
        region: "Kings Lynn",
        site_address: "School Road, King's Lynn",
        postcode: "PE31 8TE",
        lpa: "Kings Lynn",
        scope_summary: "Erection of a leisure centre with a fitness suite.",
        facility_types: ["Leisure centre"],
        contact_name: "Example Agents",
        contact_email: null,
        contact_phone: "01553 000000",
        url: "https://www.planit.org.uk/planapplic/Example/26/1/",
        score: 48,
        match_reasons: ["Keyword: leisure centre", "Keyword: fitness suite", "Decision: Permitted"],
        status: "new",
        dismiss_reason: null,
        owner_id: "",
        hubspot_deal_url: null,
        updated_at: "2026-11-26T06:20:00.000Z",
      },
      {
        id: "22222222-2222-4222-8222-222222222205",
        source: "planit",
        opportunity_type: "planning",
        title: LONG_PLANNING.slice(0, 300),
        description: LONG_PLANNING,
        buyer: "Newark and Sherwood",
        applicant: null,
        value_amount: null,
        value_currency: null,
        deadline: null,
        expected_award_date: null,
        decision_status: "Permitted",
        decision_date: "2026-11-02",
        cpv_codes: [],
        region: "Newark and Sherwood",
        site_address: "Reflective Fitness, Bowbridge Road, Newark",
        postcode: "NG24 1AA",
        lpa: "Newark and Sherwood",
        scope_summary: LONG_PLANNING,
        facility_types: [],
        contact_name: null,
        contact_email: null,
        contact_phone: null,
        url: "https://www.planit.org.uk/planapplic/newark/dental/",
        score: 52,
        match_reasons: ["Keyword: gym", "Keyword: fitness"],
        score_factors: [
          { key: "legacy", label: "Keyword: gym", value: "Keyword: gym", points: 0, reason: "Keyword: gym" },
          { key: "legacy", label: "Keyword: fitness", value: "Keyword: fitness", points: 0, reason: "Keyword: fitness" },
        ],
        score_version: "rules-v2",
        project_status: "planning_granted",
        status: "new",
        dismiss_reason: null,
        owner_id: "",
        headline: LONG_PLANNING.slice(0, 300),
        place: "Newark and Sherwood",
        kind: "planning",
        updated_at: "2026-11-26T07:00:00.000Z",
      },
];
let fixtureServiceQuote: { id: string; prices: unknown } | null = null;
const JOB_BOOKED = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1";
const JOB_PRICED = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa2";
const JOB_SITE = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa3";

const profile = {
  id: USER_ID,
  email: "alex.ives@jordanfitness.com",
  first_name: "Alex",
  last_name: "Ives",
  full_name: "Alex Ives",
  role: "admin",
  is_active: true,
  access_granted: true,
  last_sign_in_at: "2026-11-10T09:00:00Z",
  created_at: "2026-01-01T00:00:00Z",
  updated_at: "2026-11-01T00:00:00Z",
};

const categories = [
  { id: "cat-hr", name: "People", slug: "people", auto_apply_allowed: false },
  { id: "cat-health", name: "Health and safety", slug: "health-and-safety", auto_apply_allowed: true },
];

const policies = [
  {
    id: "pol-leave",
    title: "Annual leave",
    category_id: "cat-hr",
    owner_id: USER_ID,
    status: "active",
    review_date: "2027-03-01",
    current_content: "Annual leave is booked with your manager.",
    source_file_path: null,
    source_file_name: null,
    created_by: USER_ID,
    created_at: "2026-06-01T00:00:00Z",
    updated_at: "2026-09-01T00:00:00Z",
    category: categories[0],
    owner: { id: USER_ID, full_name: "Alex Ives", email: profile.email },
  },
  {
    id: "pol-site",
    title: "Site safety",
    category_id: "cat-health",
    owner_id: USER_ID,
    status: "active",
    review_date: "2026-12-01",
    current_content: "Hard hats on every install.",
    source_file_path: null,
    source_file_name: null,
    created_by: USER_ID,
    created_at: "2026-04-01T00:00:00Z",
    updated_at: "2026-08-01T00:00:00Z",
    category: categories[1],
    owner: { id: USER_ID, full_name: "Alex Ives", email: profile.email },
  },
  {
    id: "pol-hybrid",
    title: "Hybrid working",
    category_id: "cat-hr",
    owner_id: null,
    status: "draft",
    review_date: null,
    current_content: "",
    source_file_path: null,
    source_file_name: null,
    created_by: USER_ID,
    created_at: "2026-10-01T00:00:00Z",
    updated_at: "2026-10-01T00:00:00Z",
    category: categories[0],
    owner: null,
  },
];

const jobs = [
  job("aaaaaaaaaaa1", JOB_BOOKED, "booked", "Booked", "Northshore Gym", "Leeds", "LS1 4DY", "2026-11-17", "2026-11-19"),
  job("aaaaaaaaaaa2", JOB_PRICED, "priced", "Priced", "Harbour Fitness", "Brighton", "BN1 1AA", "2026-11-24", "2026-11-26"),
  job("aaaaaaaaaaa3", JOB_SITE, "on_site", "On site", "City Strength", "Manchester", "M1 2WD", "2026-11-10", "2026-11-12"),
];

function job(
  suffix: string,
  id: string,
  status: string,
  statusLabel: string,
  customer: string,
  city: string,
  postcode: string,
  start: string,
  end: string,
) {
  return {
    id,
    status,
    status_label: statusLabel,
    job_type: "install",
    cin7_number: `FIXTURE-${suffix.slice(-4)}`,
    cin7_order_number: `FIXTURE-${suffix.slice(-4)}`,
    cin7_quote_number: null,
    fixture: true,
    customer_name: customer,
    customer_segment: "independent",
    customer_type: "gym",
    postcode,
    city,
    big_install: false,
    hold_reason: null,
    requested_date: start,
    requested_end: end,
    booked_date: status === "priced" ? null : start,
    created_at: "2026-11-01T00:00:00Z",
    delivered_by: "jordan",
    big_install_triggers: [],
    arrival_window: null,
    hold_review_date: null,
    lost_reason: null,
    customer: { id: `cust-${suffix}`, name: customer, segment: "independent", customer_type: "gym", cin7_id: suffix },
    site: { id: `site-${suffix}`, name: customer, address_line1: "1 High Street", city, postcode },
    quote_versions: [],
  };
}

const effortRows = [
  {
    sku: "JF-BENCH-01",
    product_name: "Adjustable bench",
    cin7_category: "Benches",
    cin7_uom: "Each",
    needs_assembly: true,
    crew: 2,
    build_minutes: 45,
    effort_unit: "each",
    build_location: "site",
    status: "confirmed",
    notes: null,
  },
  {
    sku: "JF-SLED-10",
    product_name: "Sled track 10m",
    cin7_category: "Flooring",
    cin7_uom: "Each",
    needs_assembly: true,
    crew: 2,
    build_minutes: 180,
    effort_unit: "each",
    build_location: "site",
    status: "suggested",
    notes: null,
    suggestion_rule: "sled-track",
  },
  {
    sku: "JF-PIN-04",
    product_name: "Pin-loaded lat pulldown",
    cin7_category: "Strength",
    cin7_uom: "Each",
    needs_assembly: true,
    crew: 2,
    build_minutes: null,
    effort_unit: "each",
    build_location: "hq",
    hq_build_minutes: 90,
    hq_build_crew: 2,
    site_position_minutes: 20,
    status: "suggested",
    notes: "Build at HQ",
    suggestion_rule: "pin-loaded",
  },
  {
    sku: "JF-KBR-3",
    product_name: "3 tier kettlebell rack",
    cin7_category: "Rigs & Racks",
    cin7_uom: "Each",
    needs_assembly: null,
    crew: null,
    build_minutes: null,
    effort_unit: "each",
    build_location: "site",
    status: "suggested",
    notes: null,
    effort_class: "rack",
    rack_family: "Kettlebell rack (2-tier / 3-tier / S-Series)",
  },
];

const resources = [
  { id: "res-lee", name: "Lee", resource_type: "installer", notes: null, has_licence: true, insured: true },
  { id: "res-sam", name: "Sam", resource_type: "installer", notes: null, has_licence: true, insured: true },
  { id: "res-van", name: "Small van 1", resource_type: "van", notes: null, has_licence: false, insured: true },
];

function weekMonday() {
  const now = new Date();
  const day = now.getUTCDay() || 7;
  const monday = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() - day + 1));
  return monday.toISOString().slice(0, 10);
}

function fixtureIdentity() {
  const name = process.env.PULSE_FIXTURE_NAME?.trim();
  const email = process.env.PULSE_FIXTURE_EMAIL?.trim();
  if (!name && !email) return profile;
  const fullName = name || profile.full_name;
  const [first, ...rest] = fullName.split(" ");
  return {
    ...profile,
    email: email || profile.email,
    full_name: fullName,
    first_name: first,
    last_name: rest.join(" ") || profile.last_name,
  };
}

function sessionProfile() {
  const identity = fixtureIdentity();
  const marker = process.env.PULSE_FIXTURE_ROLE;
  if (marker === "rep" || marker === "lead" || marker === "engineer" || marker === "viewer") return { ...identity, role: "staff" as const };
  return identity;
}

function visibleCalendar() {
  const viewer = sessionProfile();
  const privileged = viewer.role === "admin";
  return [
    {
      id: "cal-leave",
      entry_type: "annual_leave",
      profile_id: "00000000-0000-4000-8000-000000000002",
      display_name: "Avery Quinn",
      starts_on: "2026-11-16",
      ends_on: "2026-11-18",
      notes: privileged ? "Family" : null,
      request_status: "confirmed",
    },
    {
      id: "cal-sick",
      entry_type: privileged ? "sick" : "off",
      profile_id: "00000000-0000-4000-8000-000000000003",
      display_name: "Blake Morgan",
      starts_on: "2026-11-19",
      ends_on: "2026-11-19",
      notes: privileged ? "Flu" : null,
      request_status: "confirmed",
    },
  ];
}

const FIXTURE_LOAD_SPACES = [
  { code: "uk-standard", kind: "pallet", name: "UK standard", length_cm: 120, width_cm: 100, height_cm: 180, max_weight_kg: 1000, tare_kg: 25, deck_cm: 15, active: true, sort_order: 10 },
  { code: "euro", kind: "pallet", name: "Euro", length_cm: 120, width_cm: 80, height_cm: 180, max_weight_kg: 1000, tare_kg: 20, deck_cm: 14, active: true, sort_order: 20 },
  { code: "container-20dc", kind: "container", name: "20ft dry", length_cm: 590, width_cm: 235, height_cm: 239, max_weight_kg: 21700, tare_kg: 0, deck_cm: 0, active: true, sort_order: 30 },
  { code: "container-40dc", kind: "container", name: "40ft dry", length_cm: 1203, width_cm: 235, height_cm: 239, max_weight_kg: 26500, tare_kg: 0, deck_cm: 0, active: true, sort_order: 40 },
  { code: "container-40hc", kind: "container", name: "40ft high cube", length_cm: 1203, width_cm: 235, height_cm: 270, max_weight_kg: 26400, tare_kg: 0, deck_cm: 0, active: true, sort_order: 50 },
  { code: "van-lwb", kind: "vehicle", name: "LWB panel van", length_cm: 350, width_cm: 178, height_cm: 189, max_weight_kg: 1200, tare_kg: 0, deck_cm: 0, active: true, sort_order: 60 },
  { code: "rigid-7-5", kind: "vehicle", name: "7.5t rigid", length_cm: 610, width_cm: 240, height_cm: 220, max_weight_kg: 2500, tare_kg: 0, deck_cm: 0, active: true, sort_order: 70 },
];

const FIXTURE_PACKING_SETTINGS: Record<string, unknown>[] = [
  { id: "default", pallet_code: "uk-standard", max_pallet_height_cm: 180, max_pallet_weight_kg: 1000, max_parcel_weight_kg: 30, max_parcel_length_cm: 120 },
];
const fixturePackEstimates: Record<string, unknown>[] = ((globalThis as { __jfFixturePackEstimates?: Record<string, unknown>[] }).__jfFixturePackEstimates ??= []);
const fixtureLoadPlans: Record<string, unknown>[] = ((globalThis as { __jfFixtureLoadPlans?: Record<string, unknown>[] }).__jfFixtureLoadPlans ??= []);
const fixtureCustomerTradeDetails: Record<string, unknown>[] = ((globalThis as { __jfFixtureCustomerTrade?: Record<string, unknown>[] }).__jfFixtureCustomerTrade ??= [
  {
    cin7_customer_id: "22222222-2222-4222-8222-222222222222",
    customer_name: "Holohan Fitness ULC",
    vat_number: "IE3638889AH",
    eori_number: "IE3638889AH001",
  },
]);

const FIXTURE_SKU_PACKAGES: Record<string, unknown>[] = [
  { id: 1, sku: "JF-RACK", product_name: "Rig upright", cin7_category: "Rigs", package_no: 1, length_cm: 110, width_cm: 40, height_cm: 25, gross_weight_kg: 48, stackable: true, max_stack: 3, can_be_on_side: false, ships_on_pallet_only: false },
  { id: 2, sku: "JF-BAND", product_name: "Band set", cin7_category: "Accessories", package_no: 1, length_cm: 30, width_cm: 20, height_cm: 12, gross_weight_kg: 4, stackable: true, max_stack: null, can_be_on_side: false, ships_on_pallet_only: false },
  { id: 3, sku: "JF-BAR", product_name: "Olympic bar", cin7_category: "Bars", package_no: 1, length_cm: null, width_cm: null, height_cm: null, gross_weight_kg: null, stackable: true, max_stack: null, can_be_on_side: true, ships_on_pallet_only: false },
];

function fixtureRadarList() {
  return radarOpportunities.map((row) => {
    const score = Number(row.score ?? 0);
    const planning = row.opportunity_type === "planning";
    const ownerId = typeof row.owner_id === "string" && row.owner_id ? row.owner_id : null;
    return {
      ...row,
      company_name: row.buyer,
      headline: row.title,
      kind: planning ? "planning" : "tender",
      place: row.lpa || null,
      priority: score >= 80 ? "hot" : score >= 60 ? "warm" : "cold",
      priority_rank: score >= 80 ? 3 : score >= 60 ? 2 : 1,
      est_value_low: row.value_amount,
      est_value_high: row.value_amount,
      project_status: planning ? "planning_granted" : "tendering",
      project_status_rank: planning ? 30 : 35,
      timing_text: typeof row.deadline === "string" ? `Deadline ${row.deadline.slice(0, 10)}` : null,
      expected_date: typeof row.deadline === "string" ? row.deadline.slice(0, 10) : null,
      outreach_status: typeof row.outreach_status === "string" ? row.outreach_status : "not_contacted",
      outreach_rank: 1,
      owner_id: ownerId,
      owner_name: ownerId === USER_ID ? "Alex Ives" : null,
      discovered_at: row.updated_at,
      next_follow_up: null,
      archived_at: null,
      contact_count: 0,
      search_text: `${row.buyer ?? ""} ${row.title ?? ""} ${row.region ?? ""} ${row.postcode ?? ""}`,
    };
  });
}

const FIXTURE_OPP = "22222222-2222-4222-8222-222222222201";
const fixtureRadarCompanies: Record<string, unknown>[] = [
  {
    id: "33333333-3333-4333-8333-333333333301",
    name: "North Norfolk District Council",
    name_key: "north norfolk district council",
    website: "https://www.north-norfolk.gov.uk",
    sector: "Local government",
    business_type: "Council",
    customer_type: "public_sector",
    city: "North Walsham",
    region: "East of England",
    country: "United Kingdom",
  },
];
const fixtureRadarContacts: Record<string, unknown>[] = [
  {
    id: "88888888-8888-4888-8888-888888888801",
    company_id: "33333333-3333-4333-8333-333333333301",
    opportunity_id: FIXTURE_OPP,
    name: "Pat Example",
    role: "Leisure manager",
    email: "pat.example@north-norfolk.gov.uk",
    phone: "01263 000000",
    linkedin_url: null,
    source_url: "https://www.north-norfolk.gov.uk/leisure",
    verification: "named_only",
    is_decision_maker: true,
    origin: "manual",
  },
];
const fixtureRadarRoutes: Record<string, unknown>[] = [
  {
    id: "99999999-9999-4999-8999-999999999901",
    company_id: "33333333-3333-4333-8333-333333333301",
    kind: "email",
    value: "leisure@north-norfolk.gov.uk",
    verification: "unverified",
    note: "Published inbox",
    origin: "manual",
  },
];
const fixtureRadarResearch: Record<string, unknown>[] = [
  {
    opportunity_id: FIXTURE_OPP,
    summary: "Council tender for a fitness suite.",
    buying_signal: "Deadline 18 Dec 2026.",
    next_action: "Call the leisure manager.",
    messaging_angle: "Layout and installation, not just supply.",
    personalisation_hook: "The sports hall is already in the notice.",
    equipment_verified: ["Cardio", "Strength"],
    equipment_inferred: ["Flooring"],
    product_fit: ["Rigs", "Cardio"],
    objections: "",
    incumbent_supplier: "",
    evidence_quote: "Supply and installation of fitness equipment.",
    research_notes: "Confirm the hall dimensions.",
  },
];
const fixtureRadarSources: Record<string, unknown>[] = [
  {
    id: "44444444-4444-4444-8444-444444444401",
    opportunity_id: FIXTURE_OPP,
    url: "https://www.find-tender.service.gov.uk/Notice/000111-2026",
    kind: "tender",
    title: "Supply and installation of fitness equipment",
    published_at: "2026-11-20T09:00:00.000Z",
    retrieved_at: "2026-11-26T06:15:00.000Z",
  },
];
const fixtureRadarHistory: Record<string, unknown>[] = [
  { id: "55555555-5555-4555-8555-555555555501", opportunity_id: FIXTURE_OPP, score: 92, version: "rules-v2", scored_at: "2026-11-26T06:15:00.000Z", factors: [] },
  { id: "55555555-5555-4555-8555-555555555502", opportunity_id: FIXTURE_OPP, score: 70, version: "rules-v1", scored_at: "2026-11-20T09:00:00.000Z", factors: [] },
];
const fixtureRadarActivity: Record<string, unknown>[] = [
  { id: "66666666-6666-4666-8666-666666666601", opportunity_id: FIXTURE_OPP, category: "import", actor_id: null, summary: "Imported", fields: [], created_at: "2026-11-26T06:15:00.000Z" },
  { id: "66666666-6666-4666-8666-666666666602", opportunity_id: FIXTURE_OPP, category: "note", actor_id: USER_ID, summary: "Note saved", fields: ["sales_notes"], created_at: "2026-11-27T10:00:00.000Z" },
];
const fixtureRadarOutreachLog: Record<string, unknown>[] = [
  {
    id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaa01",
    opportunity_id: FIXTURE_OPP,
    channel: "call",
    subject: "",
    body: "Left a message with the leisure desk.",
    logged_by: USER_ID,
    logged_at: "2026-11-27T11:00:00.000Z",
  },
];
const fixtureRadarDrafts: Record<string, unknown>[] = [
  {
    opportunity_id: FIXTURE_OPP,
    subject: "Fitness equipment for North Norfolk",
    body: "Hello,\n\nWe supply and install gym equipment, and this tender looks like a fit.\n",
    updated_by: USER_ID,
  },
];
const fixtureRadarTeam: Record<string, unknown>[] = [
  { opportunity_id: FIXTURE_OPP, profile_id: USER_ID, added_by: USER_ID, added_at: "2026-11-26T08:00:00.000Z" },
];
const fixtureRadarTasks: Record<string, unknown>[] = [
  { id: "77777777-7777-4777-8777-777777777701", opportunity_id: FIXTURE_OPP, title: "Call the leisure manager", due_on: "2026-12-12", assignee_id: USER_ID, created_by: USER_ID, completed_at: null, created_at: "2026-11-26T08:00:00.000Z" },
  { id: "77777777-7777-4777-8777-777777777702", opportunity_id: FIXTURE_OPP, title: "Check the tender pack", due_on: "2026-11-28", assignee_id: USER_ID, created_by: USER_ID, completed_at: "2026-11-28T15:00:00.000Z", created_at: "2026-11-26T08:05:00.000Z" },
];

function tables(): Record<string, Record<string, unknown>[]> {
  return {
    profiles: [sessionProfile()],
    load_spaces: FIXTURE_LOAD_SPACES,
    load_plans: fixtureLoadPlans,
    packing_settings: FIXTURE_PACKING_SETTINGS,
    sku_packages: FIXTURE_SKU_PACKAGES,
    pack_estimates: fixturePackEstimates,
    categories,
    policies,
    policy_versions: [],
    amendments: [],
    notifications: [],
    calendar_entries_visible: visibleCalendar(),
    calendar_entries: [
      {
        id: "cal-leave",
        entry_type: "annual_leave",
        profile_id: "00000000-0000-4000-8000-000000000002",
        display_name: "Avery Quinn",
        starts_on: "2026-11-16",
        ends_on: "2026-11-18",
        notes: "Family",
        request_status: "confirmed",
      },
      {
        id: "cal-sick",
        entry_type: "sick",
        profile_id: "00000000-0000-4000-8000-000000000003",
        display_name: "Blake Morgan",
        starts_on: "2026-11-19",
        ends_on: "2026-11-19",
        notes: "Flu",
        request_status: "confirmed",
      },
      {
        id: "cal-event",
        entry_type: "company_event",
        profile_id: null,
        starts_on: "2026-11-20",
        ends_on: "2026-11-20",
        notes: "All-hands",
        request_status: "confirmed",
      },
    ],
    audit_log: [],
    module_access: [
      { module_id: "people", enabled: true, profile_id: USER_ID },
      { module_id: "operations", enabled: true, profile_id: USER_ID },
      { module_id: "sales", enabled: true, profile_id: USER_ID },
    ],
    radar_settings: [
      {
        id: true,
        keywords: ["gym", "fitness", "leisure centre"],
        cpv_codes: ["3742", "3744"],
        value_bands: [
          { label: "Core supply", min: 25000, max: 150000, points: 15 },
        ],
        exclusions: ["flooring", "roofing", "cleaning", "catering", "lighting", "householder"],
        hubspot_pipeline_id: null,
        hubspot_stage_id: null,
        hubspot_owner_id: null,
        hubspot_portal_id: null,
      },
    ],
    radar_opportunities: radarOpportunities,
    radar_opportunity_list: fixtureRadarList(),
    radar_saved_views: [],
    radar_companies: fixtureRadarCompanies,
    radar_contacts: fixtureRadarContacts,
    radar_contact_routes: fixtureRadarRoutes,
    radar_research: fixtureRadarResearch,
    radar_sources: fixtureRadarSources,
    radar_score_history: fixtureRadarHistory,
    radar_activity: fixtureRadarActivity,
    radar_outreach_log: fixtureRadarOutreachLog,
    radar_outreach_drafts: fixtureRadarDrafts,
    radar_team_members: fixtureRadarTeam,
    radar_tasks: fixtureRadarTasks,
    customer_trade_details: fixtureCustomerTradeDetails,
    commercial_invoices: [fixtureCommercialInvoice()],
  };
}

function fixtureCommercialInvoice() {
  return {
    id: "c1000000-0000-4000-8000-000000000057",
    status: "issued",
    cin7_orders: [{ number: "SO-00435" }],
    document: {
      reference: "CI-2026-0057",
      issueDate: "2026-12-16",
      currency: "EUR",
      orders: ["SO-00435"],
      seller: { name: "Jordan Fitness Ltd", address: "King's Lynn", vat: "GB385438070", eori: "GB385438070001" },
      buyer: {
        name: "Holohan Fitness ULC",
        address: "Unit 1, M4 Business Park, Maynooth, Co. Kildare, W23 KX80, Ireland",
        vat: "IE3638889AH",
        eori: "IE3638889AH001",
      },
      consignee: {
        name: "Anytime Fitness Maynooth",
        address: "Anytime Fitness, Maynooth, Co. Kildare, Ireland",
        vat: "",
        eori: "",
      },
      importer: { name: "", address: "", vat: "", eori: "" },
      frenchVatNumber: "",
      frenchFiscalRepresentativeVat: "",
      ddpModel: "not_applicable",
      carrier: "Other",
      entryCountry: "",
      clearanceCountry: "",
      destinationCountry: "IE",
      incoterm: "DDP",
      namedPlace: "Maynooth, Ireland",
      deliveryCity: "Maynooth",
      procedure: "unconfirmed",
      approvedStatement: "",
      statementApprovedBy: "",
      reasonForExport: "Sale of goods",
      packages: 1,
      packageType: "Pallet",
      netWeightKg: 12,
      grossWeightKg: 14,
      freightValue: 0,
      insuranceValue: 0,
      otherChargesValue: 0,
      shipmentRef: "",
      signatory: "Jordan Fitness Ltd",
      notes: "",
      physicalShipmentConfirmed: true,
      lines: [{
        id: "line-1",
        orderNumber: "SO-00435",
        sku: "JF-1",
        productName: "Gym bench",
        orderedQuantity: 1,
        shippedQuantity: 1,
        unitNetValue: 10,
        lineNetPence: 1000,
        hsCode: "9506919000",
        originCountry: "CN",
        unitWeightKg: 12,
      }],
      shipment: {
        fao: "",
        courier: "",
        despatchDate: "2026-12-16",
        deliveryAddress: "Anytime Fitness, Maynooth, Co. Kildare, Ireland",
        contactName: "",
        contactEmail: "",
        specialInstructions: "",
        parcels: 0,
        pallets: 1,
        palletLines: [{ lengthCm: 120, widthCm: 80, depthCm: 100, weightKg: 14, kind: "pallet" }],
        deliveryPence: 0,
        surchargePence: 0,
        vatPence: 0,
        customsStatementId: "matched",
        customsStatementText: "",
        issuedAt: "2026-12-16T09:00:00.000Z",
      },
    },
  };
}

function fixtureNikQuote(id: string) {
  const lines = [
    { sku: "JF-DBR-V", description: "Vertical dumbbell rack", qty: 6, category: "Rigs & Racks", unitWeightKg: 32 },
    { sku: "JLC-HEX-PR", description: "Hex rubber dumbbell pair", qty: 60, category: "Dumbbells", unitWeightKg: 10 },
    { sku: "JF-BP-10", description: "10kg bumper plate", qty: 114, category: "Bumper Plates", unitWeightKg: 10 },
    { sku: "JF-COL", description: "Collar", qty: 45, category: "Accessories", unitWeightKg: 0.2 },
  ];
  const card = priceFitKit({
    lines: lines.map((line) => ({ sku: line.sku, productName: line.description, category: line.category, qty: line.qty })),
    tier: "ground",
    distance: estimateMilesFromKingsLynn("SO51 8PJ"),
    installDays: 1,
    crew: 2,
    onSiteHours: 4,
    localMaxMiles: 30,
    kitBolted: false,
  });
  return {
    id,
    orderNumber: "SO-01563",
    customerName: "Romsey Gym",
    orderValue: 8400,
    installPrice: card.total,
    orderWeight: 1860,
    createdAt: "2026-12-16T10:00:00.000Z",
    status: "quoted",
    assigneeId: USER_ID,
    assigneeName: "Nik",
    installId: null,
    kind: "install",
    source: "install",
    access: {
      groundFloor: "yes",
      floorLevel: null,
      steps: null,
      equipmentLift: null,
      parking: "yes",
      distance: "15 m",
      paid: "no",
      parkingNotes: "",
      accessPoint: "double_door",
      kitBolted: "no",
      otherMode: "none",
      otherText: "",
    },
    warranty: null,
    service: null,
    contactEmail: "buyer@example.com",
    installDays: 1,
    localSite: false,
    siteAddress: "Romsey, SO51 8PJ",
    postcode: "SO51 8PJ",
    quoteMode: "in_house",
    lines,
    rateCard: card,
    segment: "independent",
    canBook: true,
    canDelete: true,
  };
}

function fixtureSubcontractorQuote(id: string) {
  const lines = [
    { sku: "JF-PR-1", description: "Power rack", qty: 2, category: "Rigs & Racks", unitWeightKg: 140 },
    { sku: "JF-BN-1", description: "Adjustable bench", qty: 4, category: "Benches", unitWeightKg: 40 },
  ];
  return {
    id,
    orderNumber: "SO-01610",
    customerName: "Edinburgh Leisure",
    orderValue: 6200,
    installPrice: null,
    orderWeight: 440,
    createdAt: "2026-12-16T11:00:00.000Z",
    status: "awaiting_subcontractor",
    assigneeId: USER_ID,
    assigneeName: "Nik",
    installId: null,
    kind: "install",
    source: "install",
    access: {
      groundFloor: "no",
      floorLevel: 2,
      steps: 18,
      equipmentLift: "no",
      parking: "yes",
      distance: "40 m",
      paid: "yes",
      parkingNotes: "Pay and display",
      accessPoint: "double_door",
      kitBolted: "yes",
      otherMode: "text",
      otherText: "Loading from the lane at the rear.",
    },
    warranty: null,
    service: null,
    contactEmail: "buyer@example.com",
    installDays: 1,
    localSite: false,
    siteAddress: "Edinburgh, EH1 1YZ",
    postcode: "EH1 1YZ",
    quoteMode: "subcontractor",
    lines,
    rateCard: null,
    segment: "independent",
    canBook: false,
    canDelete: true,
  };
}

function rpcData(fn: string, args?: Record<string, unknown>) {
  const subcontractor = fixtureSubcontractorRpc(fn, args);
  if (subcontractor.handled) return subcontractor.data;
  if (fn === "workspace_is_admin") return process.env.PULSE_FIXTURE_ROLE !== "rep" && process.env.PULSE_FIXTURE_ROLE !== "lead" && process.env.PULSE_FIXTURE_ROLE !== "engineer" && process.env.PULSE_FIXTURE_ROLE !== "viewer";
  if (fn === "workspace_can") {
    const moduleName = String(args?.p_module ?? "");
    if (process.env.PULSE_FIXTURE_ROLE === "rep") return moduleName === "sales";
    if (process.env.PULSE_FIXTURE_ROLE === "engineer") return moduleName === "operations";
    if (process.env.PULSE_FIXTURE_ROLE === "lead") return moduleName === "operations" || moduleName === "sales";
    return true;
  }
  if (fn === "workspace_my_access") {
    if (process.env.PULSE_FIXTURE_ROLE === "rep") {
      return { role: "member", mode: "follow", people: "none", service: "none", supply: "none", operations: "none", sales: "edit", finance: "none", fabrications: "none" };
    }
    if (process.env.PULSE_FIXTURE_ROLE === "engineer") {
      return { role: "member", mode: "follow", people: "none", service: "none", supply: "none", operations: "view", sales: "none", finance: "none" };
    }
    if (process.env.PULSE_FIXTURE_ROLE === "lead") {
      return { role: "member", mode: "follow", people: "none", service: "none", supply: "none", operations: "edit", sales: "view", finance: "none", logistics: "none" };
    }
    if (process.env.PULSE_FIXTURE_ROLE === "viewer") {
      return { role: "member", mode: "custom", people: "none", service: "view", supply: "none", operations: "none", sales: "none", finance: "none", logistics: "none" };
    }
    if (process.env.PULSE_FIXTURE_ROLE === "admin") {
      return { role: "admin", mode: "custom", people: "edit", service: "view", supply: "none", operations: "edit", sales: "view", finance: "none", logistics: "none" };
    }
    return { role: "owner", mode: "follow", people: "edit", service: "edit", supply: "edit", operations: "edit", sales: "edit", finance: "edit", logistics: "edit", fabrications: "edit" };
  }
  if (fn === "two_step_owner_notice") return process.env.PULSE_FIXTURE_ROLE == null;
  if (fn === "two_step_enforcement") return true;
  if (fn === "two_step_due") return false;
  if (fn === "two_step_recovery_status") return { pending: false, stored: false, remaining: 0 };
  if (fn === "two_step_setup_open") return false;
  if (fn === "two_step_recovery_confirm" || fn === "two_step_recovery_store" || fn === "two_step_recovery_redeem") return fn === "two_step_recovery_redeem" ? false : null;
  if (fn === "two_step_reset_clear") return null;
  if (fn === "two_step_owner_reset") return { email: "sam.cole@jordanfitness.com" };
  if (fn === "two_step_reset_audit_list") {
    return [
      {
        id: "reset-1",
        created_at: "2026-12-04T10:15:00.000Z",
        actor_id: USER_ID,
        target_id: "00000000-0000-4000-8000-000000000002",
        actor_name: "Alex Ives",
        target_name: "Sam Cole",
        target_email: "sam.cole@jordanfitness.com",
        reason: "Lost authenticator",
        result: "cleared",
      },
    ];
  }
  if (fn === "device_trusted") return false;
  if (fn === "trust_device" || fn === "set_two_step_enforcement") return null;
  if (fn === "logistics_search_commercial_invoices") {
    const query = String(args?.p_query ?? "").trim().toLowerCase();
    const rows = [
      {
        id: "11111111-1111-4111-8111-111111111111",
        number: "CI-2026-0007-R2",
        revision: 2,
        issuedAt: "2026-11-24T09:30:00.000Z",
        customer: "NonStop Gym SA",
        destination: "CH",
        issuedBy: "Alex Ives",
        orders: ["SO-00819"],
      },
      {
        id: "22222222-2222-4222-8222-222222222222",
        number: "CI-2026-0004",
        revision: 1,
        issuedAt: "2026-11-12T09:30:00.000Z",
        customer: "Riverside Gym",
        destination: "GB",
        issuedBy: "Alex Ives",
        orders: ["SO-00710"],
      },
    ];
    return rows.filter((row) => {
      if (!query) return true;
      return row.number.toLowerCase().includes(query)
        || row.customer.toLowerCase().includes(query)
        || row.orders.some((order) => order.toLowerCase().includes(query));
    });
  }
  if (fn === "install_field_role") {
    if (process.env.PULSE_FIXTURE_ROLE === "engineer") return "engineer";
    if (process.env.PULSE_FIXTURE_ROLE === "lead") return "ops";
    if (process.env.PULSE_FIXTURE_ROLE === "rep") return "none";
    return "admin";
  }
  if (fn === "install_field_resources") {
    return {
      resources: [
        { id: "f3000000-0000-4000-8000-000000000001", name: "Lewis", profileId: null },
        { id: "f3000000-0000-4000-8000-000000000003", name: "Ben", profileId: null },
      ],
      officeIds: [],
    };
  }
  if (fn === "install_list_vans") return [{ registration: "AB12 CDE", name: "Transit" }];
  if (fn === "install_manage_vans") {
    return [{
      id: "van-1",
      registration: "AB12 CDE",
      name: "Transit",
      makeModel: "Ford Transit",
      motDue: "2026-12-01",
      taxDue: "2026-11-20",
      insuranceDue: "2027-01-15",
      serviceDue: "2026-11-30",
      notes: null,
      active: true,
    }];
  }
  if (fn === "ops_schedule") {
    const from = String(args?.p_from ?? "2026-12-07").slice(0, 10);
    const to = String(args?.p_to ?? from).slice(0, 10);
    return buildDemoSchedule(from, to);
  }
  if (fn === "install_ops_list") {
    return [
      { id: "11111111-1111-4111-8111-1111111111e5", customerName: "Harbour Gym", orderNumber: "SO-1044", startOn: "2026-12-16", endOn: "2026-12-22", lengthDays: 5, status: "requested", installers: ["Lewis Beale", "Christian Brown"], vehicles: ["AB12 CDE"], repName: "Riley Hart" },
      { id: "11111111-1111-4111-8111-1111111111a1", customerName: "Example Sports Centre", orderNumber: "EXAMPLE-00490", startOn: "2026-12-18", endOn: "2026-12-19", lengthDays: 2, status: "form_sent", installers: ["Lewis Beale"], vehicles: ["BV70 ZTG"], repName: "Alex Ives" },
      { id: "11111111-1111-4111-8111-1111111111c3", customerName: "Quay Leisure", orderNumber: "SO-1011", startOn: "2026-12-14", endOn: "2026-12-16", lengthDays: 3, status: "qc", installers: ["Christian Brown"], vehicles: ["ML73 NBM"], repName: "Riley Hart" },
      { id: "11111111-1111-4111-8111-1111111111d4", customerName: "Northside Fitness", orderNumber: "SO-1009", startOn: "2026-12-01", endOn: "2026-12-02", lengthDays: 2, status: "completed", installers: ["Lewis Beale"], vehicles: ["AB12 CDE"], repName: "Riley Hart" },
    ];
  }
  if (fn === "install_resource_choices") {
    return {
      installers: [
        { id: "res-lewis", name: "Lewis Beale" },
        { id: "res-christian", name: "Christian Brown" },
      ],
      vans: [
        { id: "res-van", name: "AB12 CDE" },
        { id: "res-crafter", name: "BV70 ZTG" },
      ],
    };
  }
  if (fn === "install_work_board") {
    return [
      { id: "task-hotel", kind: "hotel", title: "Book hotel for installers", status: "open", dueAt: "2026-12-09T08:00:00Z", completedAt: null, wasLate: false, orderNeeded: false, items: [], assignees: [{ id: "alex", name: "Alex Ives" }] },
      { id: "task-kit", kind: "kit", title: "Kit check", status: "open", dueAt: "2026-12-14T08:00:00Z", completedAt: null, wasLate: false, orderNeeded: false, items: [
        { key: "stair_climber_battery", label: "Electric stair climber battery charged", done: false },
        { key: "jigsaw_blades", label: "Enough of the right jigsaw blades for cutting the floor tiles", done: true },
        { key: "protective_sheeting", label: "Enough protective sheeting", done: false },
      ], assignees: [{ id: "lewis", name: "Lewis Beale" }, { id: "christian", name: "Christian Brown" }] },
      { id: "task-qc", kind: "qc", title: "QC check", status: "done", dueAt: "2026-12-15T08:00:00Z", completedAt: "2026-12-15T18:00:00Z", wasLate: true, orderNeeded: false, items: [], assignees: [{ id: "lewis", name: "Lewis Beale" }] },
    ];
  }
  if (fn === "install_booking_clashes") {
    return ["Lewis Beale is on install SO-1002", "Christian Brown has a service visit at Harbour Gym"];
  }
  if (fn === "ops_pulse") {
    return {
      installsToday: [{ id: "11111111-1111-4111-8111-1111111111a1", kind: "install", orderNumber: "EXAMPLE-00490", customerName: "Example Sports Centre", startOn: "2026-11-16" }],
      installsWeek: [{ id: "11111111-1111-4111-8111-1111111111a1", kind: "install", orderNumber: "EXAMPLE-00490", customerName: "Example Sports Centre", startOn: "2026-11-16" }],
      servicesToday: [],
      servicesWeek: [],
      off: [{ name: "Lewis", label: "sickness", startsOn: "2026-11-12", endsOn: "2026-11-13" }],
      vansOut: [{ id: "11111111-1111-4111-8111-1111111111a1", registration: "AB12 CDE", orderNumber: "EXAMPLE-00490" }],
      overdue: [{ id: "task-1", title: "Chase access form", dueAt: "2026-11-01T09:00:00Z", assignee: "Sam Cole" }],
      warnings: [{ label: "AB12 CDE", detail: "Tax 2026-11-20", href: "/operations/fleet" }],
    };
  }
  if (fn === "people_resource_absence") {
    return [
      { id: "unavail-1", name: "Lewis", startsOn: "2026-11-12", endsOn: "2026-11-13", reason: "sickness", notes: null },
    ];
  }
  if (fn === "sales_pulse") {
    const rep = typeof args?.p_rep === "string" ? args.p_rep : null;
    const admin = process.env.PULSE_FIXTURE_ROLE !== "rep";
    const mine = !rep || rep === USER_ID;
    return {
      admin,
      repId: admin ? rep : USER_ID,
      reps: admin
        ? [
            { id: USER_ID, name: "Alex Ives" },
            { id: "00000000-0000-4000-8000-000000000003", name: "Riley Hart" },
          ]
        : [],
      waiting: [],
      replies: mine
        ? [{ id: "11111111-1111-4111-8111-1111111111b2", kind: "install", orderNumber: "SO-1002", customerName: "Northside Fitness", awaiting: 1 }]
        : [],
      access: mine
        ? [{ id: "11111111-1111-4111-8111-1111111111a1", kind: "install", orderNumber: "EXAMPLE-00490", customerName: "Example Sports Centre", startOn: "2026-11-16" }]
        : [],
      week: mine
        ? [{ id: "11111111-1111-4111-8111-1111111111a1", kind: "install", orderNumber: "EXAMPLE-00490", customerName: "Example Sports Centre", startOn: "2026-11-16" }]
        : [],
    };
  }
  if (fn === "install_kit_follow_up") {
    return {
      lines: [
        { code: "JF-C2SE-2", description: "Concept2 SkiErg", qty: 1, fulfilment: "installed" },
        { code: "JF-KBR-3", description: "3 tier kettlebell rack", qty: 2, fulfilment: "to_follow" },
      ],
      followUp: { id: "task-kit", title: "Kit still to follow", status: "open", body: "2 x 3 tier kettlebell rack" },
    };
  }
  if (fn === "install_visit_context") {
    const id = String(args?.p_install ?? "");
    const submitted = id.endsWith("2222");
    return {
      role: "admin",
      engineerName: "Sam Cole",
      submitted,
      risk: { answers: { accessClear: true, floorSuitable: true, powerSafe: true, handlingPlanned: true, peopleBriefed: true, notes: "" } },
      lines: [
        { sku: "", description: "Picking error sales order total", productLine: null, category: null, qty: 1 },
        { sku: "JF-C2SE-2", description: "Concept2 SkiErg", productLine: null, category: null, qty: 1 },
      ],
      job: {
        id,
        orderNumber: "SO-00526",
        customerName: "Sample Gym",
        siteAddress: "1 High Street, King's Lynn, PE30 4JJ",
        contactName: "Alex",
        contactPhone: "01553 000000",
        contactEmail: null,
        startOn: "2026-11-16",
        endOn: "2026-11-16",
        status: submitted ? "completed" : "booked",
      },
    };
  }
  if (fn === "install_field_home") {
    const role = process.env.PULSE_FIXTURE_ROLE === "engineer" ? "engineer" : process.env.PULSE_FIXTURE_ROLE === "lead" ? "ops" : "admin";
    return { role, jobs: [], needsLink: false };
  }
  if (fn === "workspace_directory") {
    return [
      {
        id: USER_ID,
        email: profile.email,
        first_name: "Alex",
        last_name: "Ives",
        full_name: profile.full_name,
        workspace_role: "owner",
        manager_id: null,
        access_mode: "follow",
        team_member_type: "not_field_engineer",
        is_active: true,
        teams: ["Management"],
        effective: { people: "edit", service: "edit", supply: "edit", operations: "edit", sales: "edit", finance: "edit" },
      },
      {
        id: "00000000-0000-4000-8000-000000000002",
        email: "sam.cole@jordanfitness.com",
        first_name: "Sam",
        last_name: "Cole",
        full_name: "Sam Cole",
        workspace_role: "member",
        manager_id: USER_ID,
        access_mode: "follow",
        team_member_type: "not_field_engineer",
        is_active: true,
        teams: ["Installs"],
        effective: { people: "view", operations: "edit", sales: "none", service: "none", supply: "none", finance: "none" },
      },
      {
        id: "00000000-0000-4000-8000-000000000003",
        email: "riley.hart@jordanfitness.com",
        first_name: "Riley",
        last_name: "Hart",
        full_name: "Riley Hart",
        workspace_role: "member",
        manager_id: null,
        access_mode: "custom",
        team_member_type: "primary_field_engineer",
        is_active: true,
        teams: ["Sales"],
        effective: { people: "none", service: "view", supply: "none", operations: "none", sales: "edit", finance: "none" },
      },
    ];
  }
  if (fn === "workspace_people") {
    const rows = rpcData("workspace_directory") as Array<Record<string, unknown>>;
    return rows.map((row) => ({
      id: row.id,
      name: row.full_name,
      workspace_role: row.workspace_role,
      is_active: row.is_active,
    }));
  }
  if (fn === "workspace_member_list") {
    const rows = rpcData("workspace_directory") as Array<Record<string, unknown>>;
    return rows.map((row) => ({
      ...row,
      last_sign_in_at: row.id === USER_ID ? "2026-11-20T09:00:00.000Z" : null,
      two_step: row.id === USER_ID,
      teams: ((row.teams as string[]) ?? []).map((name) => ({ id: name, name })),
      access: ["people", "operations", "sales", "logistics"].map((pulse) => ({
        pulse,
        level: ((row.effective as Record<string, string>) ?? {})[pulse] ?? (row.workspace_role === "owner" ? "edit" : "none"),
        source: row.access_mode === "custom" ? "Override" : row.workspace_role === "owner" ? "Owner" : String((row.teams as string[])?.[0] ?? "None"),
      })),
    }));
  }
  if (fn === "workspace_member") {
    const rows = rpcData("workspace_member_list") as Array<{ id: string }>;
    return rows.find((row) => row.id === args?.p_id) ?? null;
  }
  if (fn === "workspace_member_activity") {
    const id = String(args?.p_id ?? "");
    const before = typeof args?.p_before === "string" ? Date.parse(args.p_before) : Number.POSITIVE_INFINITY;
    const limit = typeof args?.p_limit === "number" ? args.p_limit : 50;
    const alex = USER_ID;
    const sam = "00000000-0000-4000-8000-000000000002";
    const row = (eventId: string, at: string, action: string, entityId: string | null) => ({
      id: eventId,
      at,
      action,
      actor_id: alex,
      actor_name: "Alex Ives",
      entity_type: "profile",
      entity_id: entityId,
      before: null,
      after: action === "user.signed_in" ? { at } : { email: "person@jordanfitness.com" },
    });
    let rows: ReturnType<typeof row>[] = [];
    if (id === sam) {
      rows = [
        row("act-sam-resent", "2026-11-18T09:30:00.000Z", "user.invite_resent", sam),
        row("act-sam-invited", "2026-11-01T09:00:00.000Z", "user.invited", null),
      ];
    } else if (id === alex) {
      rows = [
        row("act-alex-sign", "2026-11-20T09:00:00.000Z", "user.signed_in", alex),
        row("act-alex-access", "2026-11-12T11:15:00.000Z", "user.access_changed", alex),
        row("act-alex-name", "2026-11-02T08:05:00.000Z", "user.name_changed", alex),
      ];
      for (let index = 0; index < 52; index += 1) {
        const at = new Date(Date.UTC(2025, 11, 31, 12, 0, 0) - index * 60 * 60 * 1000).toISOString();
        rows.push(row(`act-alex-old-${index}`, at, "user.access_changed", alex));
      }
    }
    return rows
      .filter((event) => Date.parse(event.at) < before)
      .sort((left, right) => Date.parse(right.at) - Date.parse(left.at))
      .slice(0, limit);
  }
  if (fn === "workspace_pending_invites") {
    return [{ email: "new.person@jordanfitness.com", full_name: "New Person", role: "staff", created_at: "2026-11-01T00:00:00.000Z" }];
  }
  if (fn === "workspace_revoke_invite") return null;
  if (fn === "org_chart") {
    return {
      companies: [
        { id: "co-jf", name: "Jordan Fitness" },
        { id: "co-jm", name: "Jordan Metalwork" },
      ],
      positions: [
        { id: "pos-dir", title: "Directors", reports_to: null, company_id: "co-jf", allow_multiple: true, archived: false, holders: [{ id: "e-neil", name: "Neil" }, { id: "e-deb", name: "Deborah" }] },
        { id: "pos-sales", title: "Sales Director", reports_to: "pos-dir", company_id: "co-jf", allow_multiple: false, archived: false, holders: [] },
        { id: "pos-ops", title: "Operations Manager", reports_to: "pos-dir", company_id: "co-jf", allow_multiple: false, archived: false, holders: [{ id: "e-simon", name: "Simon" }] },
      ],
      people: [
        { id: "e-neil", name: "Neil", position_id: "pos-dir", company_id: "co-jf", company: "Jordan Fitness", lead_id: null, lead: null, manager: null, director: true },
        { id: "e-simon", name: "Simon", position_id: "pos-ops", company_id: "co-jf", company: "Jordan Fitness", lead_id: null, lead: null, manager: "Neil", director: false },
        { id: "e-open", name: "Unassigned Person", position_id: null, company_id: "co-jf", company: "Jordan Fitness", lead_id: null, lead: null, manager: null, director: false },
      ],
    };
  }
  if (fn === "workspace_teams") {
    return [
      { id: "team-sales", name: "Sales", members: 4 },
      { id: "team-installs", name: "Installs", members: 6 },
      { id: "team-aftersales", name: "Aftersales", members: 2 },
      { id: "team-operations", name: "Operations", members: 3 },
      { id: "team-office", name: "Office", members: 3 },
      { id: "team-management", name: "Management", members: 2 },
    ];
  }
  if (fn === "service_get_ingest") return null;
  if (fn === "service_put_ingest") return "ingest-1";
  if (fn === "service_current_rates") {
    return {
      id: "rate-1",
      label: "2026-11-11-standalone-v1",
      callout_gbp: 99,
      per_machine_gbp: 59,
      uplift: 1.08,
      twice_yearly_factor: 0.92,
      cardio_rate: 0.05,
      strength_rate: 0.03,
      rack_rate: 0.02,
      extension_factor: 1.3,
      per_site_gbp: 150,
      bundle_incentive_gbp: 195,
      portfolio_factor: 0.9,
    };
  }
  if (fn === "service_list_rules") {
    return [{ match_kind: "description_contains", match_value: "bench", category: "adjustable_bench", priority: 10, note: "Benches" }];
  }
  if (fn === "service_can_see_flags") return process.env.PULSE_FIXTURE_ROLE !== "rep";
  if (fn === "service_save_quote") {
    fixtureServiceQuote = { id: "svc-quote-1", prices: args?.p_prices ?? null };
    return fixtureServiceQuote.id;
  }
  if (fn === "service_read_quote") return fixtureServiceQuote;
  if (fn === "service_set_proposal_path" || fn === "save_person_name" || fn === "service_save_rates" || fn === "service_upsert_rule") return true;
  if (fn === "orbit_office_context") {
    if (process.env.PULSE_FIXTURE_ROLE === "rep") return { has_module: true, ops_role: "sales", is_owner: false, operations: "none", sales: "edit" };
    if (process.env.PULSE_FIXTURE_ROLE === "engineer") return { has_module: true, ops_role: "engineer", is_owner: false, operations: "view", sales: "none" };
    if (process.env.PULSE_FIXTURE_ROLE === "lead") return { has_module: true, ops_role: "install_lead", is_owner: false, operations: "edit", sales: "view" };
    return { has_module: true, ops_role: "admin_owner", is_owner: true, operations: "edit", sales: "edit" };
  }
  if (fn === "orbit_list_jobs") return jobs;
  if (fn === "orbit_get_job") return jobs.find((row) => row.id === args?.p_job_id) ?? null;
  if (fn === "orbit_list_notifications") return [];
  if (fn === "orbit_list_tasks") return [];
  if (fn === "orbit_list_gate_overrides") return [];
  if (fn === "install_notify_people") {
    return [
      { id: "11111111-1111-4111-8111-111111111111", name: "Alex Ives", selected: true },
      { id: "22222222-2222-4222-8222-222222222222", name: "Simon Darlow", selected: true },
    ];
  }
  if (fn === "install_set_notify_recipients") return true;
  if (fn === "orbit_read_settings") {
    return {
      settings: null,
      pricing_settings: {
        version: 3,
        markup_independent: 0.4,
        markup_franchisee: 0.4,
        markup_trade: 0.5,
        markup_big_corporate: 0.8,
        min_job_charge: 450,
        margin_floor_pct: 0.18,
        custom_deposit_fraction: 0.5,
        large_order_threshold: 25000,
        variation_rounding_hours: 0.5,
        sled_track_width_m: 1.2,
        sled_base_minutes: 180,
        sled_base_length_m: 10,
        sled_extra_minutes_per_m: 6,
        access_floor_uplift: 40,
        access_step_uplift: 8,
        access_long_carry_threshold_m: 25,
        access_long_carry_uplift: 75,
        change_reason: null,
        created_at: "2026-10-01T00:00:00Z",
      },
    };
  }
  if (fn === "orbit_read_terms") {
    return {
      id: "terms-1",
      version_label: "2026.1",
      is_live: true,
      charges_grid: { lines: [{ label: "Installer hour", rate: 45, unit: "hour" }] },
      cancellation_schedule: { rows: [{ notice: "More than 7 days", charge_pct: 0 }, { notice: "Under 48 hours", charge_pct: 100, plus_third_party_costs: true }] },
      created_at: "2026-01-01T00:00:00Z",
    };
  }
  if (fn === "orbit_cin7_category_defaults") {
    return [{ category: "Benches", needs_assembly: true, crew: 2, build_minutes: 45, effort_unit: "each", build_location: "site", status: "confirmed", notes: "" }];
  }
  if (fn === "orbit_categories_without_default") return [];
  if (fn === "orbit_list_sku_effort") {
    const search = String(args?.p_search ?? "").toLowerCase();
    const category = String(args?.p_category ?? "");
    const status = String(args?.p_status ?? "");
    const rows = effortRows.filter((row) => {
      if (search && !`${row.sku} ${row.product_name}`.toLowerCase().includes(search)) return false;
      if (category && row.cin7_category !== category) return false;
      if (status === "needs-review") {
        const review = (row.effort_class === "rack" || row.effort_class === "unsure") && row.needs_assembly == null;
        if (!review) return false;
      } else if (status === "no-build-time") {
        const effort = row as { effort_class?: string; needs_assembly?: boolean | null; build_minutes?: number | null };
        const missing = (effort.effort_class === "rack" || effort.effort_class === "needs_build" || effort.effort_class === "unsure") && (effort.needs_assembly == null || effort.build_minutes == null);
        if (!missing) return false;
      } else if (status && row.status !== status) return false;
      return true;
    });
    const reviewCount = effortRows.filter((row) => row.status === "suggested" || ((row.effort_class === "rack" || row.effort_class === "unsure") && row.needs_assembly == null)).length;
    return { review_count: reviewCount, name_rule_count: 2, total: rows.length, categories: ["Benches", "Flooring", "Strength", "Rigs & Racks"], rows };
  }
  if (fn === "orbit_calendar") {
    const monday = weekMonday();
    return {
      resources,
      reservations: [{ resource_id: "res-lee", job_id: JOB_SITE, day: monday, kind: "pencil", cin7_number: "FIXTURE-aaa3" }],
      unavailability: [],
    };
  }
  if (fn === "orbit_job_workings") return fixtureNeedsReviewQuote();
  if (fn === "orbit_job_requirements") {
    return { installers: 2, licensed_drivers: 1, van_size: "small", van_count: 1, stair_climber: false, install_days: 2 };
  }
  if (fn === "orbit_pricing_snapshot") {
    return {
      markup_independent: 0.4,
      markup_franchisee: 0.4,
      markup_trade: 0.5,
      markup_big_corporate: 0.8,
      min_job_charge: null,
      margin_floor_pct: null,
      large_order_threshold: 50000,
      variation_rounding_hours: 0.5,
      sled_track_width_m: null,
      sled_base_minutes: 180,
      sled_base_length_m: 10,
      sled_extra_minutes_per_m: 6,
      access_floor_uplift: 40,
      access_step_uplift: 8,
      access_long_carry_threshold_m: 25,
      access_long_carry_uplift: 75,
    };
  }
  if (fn === "orbit_sku_effort_for_pricing") return [];
  if (fn === "orbit_record_fixture_quote" || fn === "orbit_record_cin7_sale") return { job_id: JOB_PRICED };
  if (fn === "orbit_save_job_requirements" || fn === "orbit_remember_segment" || fn === "install_remember_booked_segment") return true;
  if (fn === "install_save_quote") return "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1";
  if (fn === "sales_quote_board") {
    return [
      {
        id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1",
        orderNumber: "SO-2201",
        customerName: "Docklands Gym",
        orderValue: 18400,
        installPrice: 2400,
        orderWeight: 860,
        createdAt: "2026-12-02T10:00:00.000Z",
        status: "quoted",
        assigneeId: USER_ID,
        assigneeName: "Nik",
        installId: null,
        kind: "install",
        source: "install",
      },
      {
        id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa2",
        orderNumber: "SO-2188",
        customerName: "Harbour Club",
        orderValue: 9600,
        installPrice: 1800,
        orderWeight: 420,
        createdAt: "2026-12-08T10:00:00.000Z",
        status: "form_sent",
        assigneeId: "00000000-0000-4000-8000-000000000002",
        assigneeName: "Aislin",
        installId: "11111111-1111-4111-8111-1111111111a1",
        kind: "install",
        source: "install",
      },
      {
        id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa3",
        orderNumber: "SO-2170",
        customerName: "Northside Fitness",
        orderValue: 4200,
        installPrice: null,
        orderWeight: null,
        createdAt: "2026-11-20T10:00:00.000Z",
        status: "quoted",
        assigneeId: "00000000-0000-4000-8000-000000000002",
        assigneeName: "Aislin",
        installId: null,
        kind: "ppm",
        source: "service",
      },
      {
        id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa4",
        orderNumber: "SO-2194",
        customerName: "Metro Athletic",
        orderValue: 22100,
        installPrice: 3100,
        orderWeight: 540,
        createdAt: "2026-12-11T10:00:00.000Z",
        status: "quoted",
        assigneeId: USER_ID,
        assigneeName: "Nik",
        installId: null,
        kind: "combined",
        source: "install",
      },
    ];
  }
  if (fn === "sales_quote_delete") {
    const id = String(args?.p_id ?? "");
    if (id.endsWith("aaa2")) throw new Error("app: That quote is already booked.");
    return null;
  }
  if (fn === "sales_quote_read") {
    const id = String(args?.p_id ?? "");
    if (id.endsWith("aaa6")) return fixtureNikQuote(id);
    if (id.endsWith("aaa5")) return fixtureSubcontractorQuote(id);
    return {
      id,
      orderNumber: id.endsWith("aaa3") ? "SO-2170" : "SO-2201",
      customerName: id.endsWith("aaa3") ? "Northside Fitness" : "Docklands Gym",
      orderValue: id.endsWith("aaa3") ? 4200 : 18400,
      installPrice: id.endsWith("aaa3") ? null : 2400,
      orderWeight: id.endsWith("aaa3") ? null : 860,
      createdAt: "2026-12-02T10:00:00.000Z",
      status: "quoted",
      assigneeId: id.endsWith("aaa1") ? USER_ID : "00000000-0000-4000-8000-000000000002",
      assigneeName: id.endsWith("aaa1") ? "Nik" : "Aislin",
      installId: null,
      kind: id.endsWith("aaa3") ? "ppm" : id.endsWith("aaa4") ? "combined" : "install",
      source: id.endsWith("aaa3") ? "service" : "install",
      access: id.endsWith("aaa3") ? null : {
        groundFloor: "no",
        floorLevel: 2,
        steps: 8,
        equipmentLift: "yes",
        parking: "yes",
        distance: "40 m",
        paid: "no",
        parkingNotes: "Loading bay",
        accessPoint: "double_door",
        otherMode: "none",
        otherText: "",
      },
      warranty: null,
      service: id.endsWith("aaa3")
        ? { id, sites: [{ name: "Northside Fitness", prices: { annualPm: 900, twiceYearlyPm: 1500, extendedWarrantyOneOff: 700, annualBundleYear1: 1400, twiceBundleYear1: 1900 } }] }
        : null,
      contactEmail: "buyer@example.com",
      installDays: 1,
      localSite: true,
      siteAddress: "1 Harbour Road",
      segment: "independent",
      canBook: !id.endsWith("aaa2") && !id.endsWith("aaa3"),
      canDelete: process.env.PULSE_FIXTURE_ROLE !== "engineer" && process.env.PULSE_FIXTURE_ROLE !== "lead" && process.env.PULSE_FIXTURE_ROLE !== "viewer",
    };
  }
  if (fn === "install_recent_quotes") {
    return [
      { id: "22222222-2222-4222-8222-222222222221", orderNumber: "SO-2201", customerName: "Docklands Gym", installPrice: 840, booked: false, updatedAt: "2026-12-04T09:00:00.000Z" },
      { id: "22222222-2222-4222-8222-222222222222", orderNumber: "SO-1002", customerName: "Northside Fitness", installPrice: 1260, booked: true, updatedAt: "2026-12-03T15:00:00.000Z" },
    ];
  }
  if (fn === "install_available_starts") {
    const from = String(args?.p_from ?? "2026-11-16").slice(0, 10);
    const to = String(args?.p_to ?? isoPlus(from, 42)).slice(0, 10);
    const dates: string[] = [];
    let cursor = from;
    let guard = 0;
    while (cursor <= to && guard < 130) {
      const day = new Date(`${cursor}T12:00:00Z`).getUTCDay();
      if (day !== 0 && day !== 6) dates.push(cursor);
      cursor = isoPlus(cursor, 1);
      guard += 1;
    }
    return dates;
  }
  if (fn === "install_book") {
    const start = String(args?.p_start ?? "2026-11-16").slice(0, 10);
    return fixtureInstall(start, String(args?.p_warranty ?? "none"), true);
  }
  if (fn === "install_calendar") {
    const spanning = fixtureInstall("2026-11-13", "annual", true, "booked", "awaiting_access");
    spanning.endOn = "2026-11-17";
    const rows = [
      spanning,
      fixtureInstall("2026-11-23", "none", false, "booked", "booked"),
      fixtureInstall("2026-11-18", "none", true, "completed", "ready"),
      fixtureInstall("2026-10-20", "none", false, "completed", "completed"),
    ];
    const visible = rows.filter((row) => row.stage !== "completed");
    return args?.p_mine ? visible.filter((row) => row.bookingRepId === USER_ID) : visible;
  }
  if (fn === "install_archive_due") return 0;
  if (fn === "install_list_archived") {
    const query = String(args?.p_query ?? "").trim().toLowerCase();
    const archived = [{
      id: "11111111-1111-4111-8111-1111111111d4",
      orderNumber: "SO-1009",
      customerName: "Northside Fitness",
      status: "completed",
      completedAt: "2026-10-20T12:00:00Z",
      archivedAt: "2026-10-21T12:00:00Z",
      startOn: "2026-10-20",
    }];
    return archived.filter((row) => query === "" || row.orderNumber.toLowerCase().includes(query) || row.customerName.toLowerCase().includes(query));
  }
  if (fn === "install_restore") return true;
  if (fn === "install_visit_photos") {
    return [
      { id: "44444444-4444-4444-8444-444444444444", kind: "concern", bucket: "job-sheets", path: "ops/visit/concern.jpg", createdAt: "2026-11-13T09:00:00Z" },
      { id: "55555555-5555-4555-8555-555555555555", kind: "equipment", bucket: "job-sheets", path: "ops/visit/equipment.jpg", createdAt: "2026-11-13T15:00:00Z" },
    ];
  }
  if (fn === "install_access_preview") {
    const hash = String(args?.p_token_hash ?? "");
    const submitted = hash === "910e32b68f763654876df78b27a8bebe721aa6520b9784264eafe32397a6e0f0";
    return {
      install_id: submitted ? "11111111-1111-4111-8111-1111111111c3" : "11111111-1111-4111-8111-1111111111a1",
      customer_name: "Example Sports Centre",
      site_address: "1 Harbour Road",
      submitted,
      media_count: submitted ? 1 : 0,
      accepted_by_name: submitted ? "Alex Example" : null,
      answers: submitted ? { groundFloor: true, floorNumber: null, hasLift: false, dropZone: "Front car park" } : null,
      terms: {
        id: "terms-1",
        version_label: "v1-original",
        lines: [
          { label: "Additional installer time, within agreed hours", rate: 30, unit: "per installer per hour" },
          { label: "Additional installer time, outside agreed hours", rate: 45, unit: "per installer per hour" },
          { label: "Site survey (where required)", rate: 250, mileage: 0.5, unit: "flat plus per mile" },
          { label: "Materials and consumables", basis: "cost_plus_25" },
          { label: "Abortive visit (site not ready, access refused, no signatory)", rate: 300, mileage: 0.5, unit: "per crew day plus per mile" },
          { label: "Equipment movement beyond the agreed floor plan", basis: "additional_installer_time" },
          { label: "Waste removal beyond packaging", rate: 45, unit: "per collection" },
          { label: "Parking, permits, congestion fees (clause 8)", basis: "at_cost" },
        ],
      },
      media: submitted
        ? [{ id: "media-1", kind: "photo", fileName: "door.jpg", mime: "image/jpeg", bucket: "access-media", path: "ops/11111111-1111-4111-8111-1111111111c3/door.jpg" }]
        : [],
    };
  }
  if (fn === "orbit_register_file") return "22222222-2222-4222-8222-222222222222";
  if (fn === "install_save_access") return { ok: true };
  if (fn === "install_prepare_quote_email") {
    const given = String(args?.p_email ?? "").trim().toLowerCase();
    if (given && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(given)) throw new Error("app: Enter an email address.");
    return given || null;
  }
  if (fn === "install_access_email_context") {
    return {
      contactName: "Alex Example",
      customerName: "Example Sports Centre",
      orderNumber: "SO-00650",
      siteAddress: "Unit 1, Example Road, King's Lynn, PE30 4JJ",
      postcode: "PE30 4JJ",
      repName: "Alex Ives",
      repEmail: "alex.ives@jordanfitness.com",
    };
  }
  if (fn === "install_set_contact_email" || fn === "install_revoke_access_links" || fn === "install_mark_access_sent") return true;
  if (fn === "install_read") {
    const id = String(args?.p_id ?? "");
    if (id.endsWith("e5")) {
      const requested = fixtureInstall("2026-12-16", "none", true, "requested", "booked");
      requested.endOn = "2026-12-22";
      requested.customerName = "Harbour Gym";
      requested.orderNumber = "SO-1044";
      requested.resources = [
        { id: "res-lewis", name: "Lewis Beale" },
        { id: "res-christian", name: "Christian Brown" },
        { id: "res-van", name: "AB12 CDE" },
      ];
      return requested;
    }
    const row = id.endsWith("b2")
      ? fixtureInstall("2026-11-23", "none", false)
      : id.endsWith("c3")
        ? fixtureInstall("2026-11-18", "none", true, "completed", "ready")
        : id.endsWith("d4")
          ? fixtureInstall("2026-10-20", "none", false, "completed", "completed")
          : fixtureInstall("2026-11-16", "annual", true, "booked", "awaiting_access");
    if (process.env.PULSE_FIXTURE_ROLE === "rep") {
      const source = row as Record<string, unknown>;
      const sales: Record<string, unknown> = {};
      for (const key of ["id", "orderNumber", "goodsNet", "installPrice", "warrantyOption", "warrantyPrice", "startOn", "endOn", "customerName", "contactName", "contactEmail", "contactPhone", "siteAddress", "status", "stage", "bookingRepId", "bookingRepName", "proposalPath", "serviceQuoteId"]) {
        sales[key] = source[key];
      }
      return sales;
    }
    return row;
  }
  if (fn === "install_move") {
    const start = String(args?.p_start ?? "2026-11-18").slice(0, 10);
    return fixtureInstall(start, "annual", true);
  }
  if (fn === "install_set_status") return fixtureInstall("2026-11-16", "annual", true, String(args?.p_status ?? "booked"));
  if (fn === "install_cancel") return fixtureInstall("2026-11-16", "annual", true, "cancelled");
  if (fn === "service_people") {
    return [
      { id: "f3000000-0000-4000-8000-000000000001", name: "Lewis" },
      { id: "f3000000-0000-4000-8000-000000000002", name: "Peter" },
      { id: "f3000000-0000-4000-8000-000000000003", name: "Christian" },
    ];
  }
  if (fn === "service_board") {
    const from = String(args?.p_from ?? "2026-11-26").slice(0, 10);
    const to = String(args?.p_to ?? from).slice(0, 10);
    const day = from <= "2026-11-26" && to >= "2026-11-26" ? "2026-11-26" : from;
    return {
      from,
      to,
      canEdit: process.env.PULSE_FIXTURE_ROLE !== "engineer" && process.env.PULSE_FIXTURE_ROLE !== "viewer",
      people: [
        { id: "f3000000-0000-4000-8000-000000000001", name: "Lewis" },
        { id: "f3000000-0000-4000-8000-000000000002", name: "Peter" },
        { id: "f3000000-0000-4000-8000-000000000003", name: "Christian" },
      ],
      vehicles: [
        { id: "van-1", name: "BV70 ZTG · VW Crafter" },
      ],
      conflicts: [
        { resourceId: "f3000000-0000-4000-8000-000000000001", day, kind: "install", label: "EXAMPLE-00490", href: "/operations/installs/11111111-1111-4111-8111-1111111111a1" },
        { resourceId: "f3000000-0000-4000-8000-000000000002", day, kind: "leave", label: "annual_leave", href: null },
      ],
      stops: [
        { id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1", resourceId: "f3000000-0000-4000-8000-000000000003", day, stopOrder: 1, customerName: "Riverside Gym", postcode: "PE30 4JJ", city: "King's Lynn", visitType: "repair", status: "scheduled", durationMinutes: 90, windowStart: "09:00", windowEnd: "11:00", assigneeCount: 1 },
        { id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa2", resourceId: "f3000000-0000-4000-8000-000000000003", day, stopOrder: 2, customerName: "Harbour Fitness", postcode: "NR1 1AA", city: "Norwich", visitType: "swap", status: "scheduled", durationMinutes: 60, windowStart: null, windowEnd: null, assigneeCount: 1 },
        { id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1", resourceId: "van-1", day, stopOrder: 0, customerName: "Riverside Gym", postcode: "PE30 4JJ", city: "King's Lynn", visitType: "repair", status: "scheduled", durationMinutes: 90, windowStart: "09:00", windowEnd: "11:00", assigneeCount: 1 },
      ],
    };
  }
  if (fn === "service_visit_open" || fn === "service_visit_day") {
    const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/London", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
    const visit = {
      id: String(args?.p_visit ?? "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1"),
      siteId: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb1",
      customerName: "Riverside Gym",
      addressLine1: "1 High Street",
      addressLine2: "",
      city: "King's Lynn",
      postcode: "PE30 4JJ",
      contactName: "Pat Example",
      contactPhone: "01603 000000",
      contactEmail: "desk@example.com",
      visitType: "repair",
      notes: "Belt slipping on the treadmill.",
      cin7OrderNumber: "SO-00490",
      hubspotTicket: "",
      visitOn: today,
      windowStart: "09:00",
      windowEnd: "11:00",
      durationMinutes: 90,
      status: "scheduled",
      incompleteReason: "",
      completionNote: "",
      assignees: [{ id: "f3000000-0000-4000-8000-000000000003", name: "Christian", stopOrder: 1 }],
      vehicles: [{ id: "van-1", name: "BV70 ZTG · VW Crafter" }],
      lines: [{ kind: "work", sku: "JF-TREAD", serial: "SN-100", fault: "Belt slip", parts: "Belt kit", description: "Treadmill" }],
      assets: [{ id: "cccccccc-cccc-4ccc-8ccc-ccccccccccc1", make: "Jordan", model: "Runner", serial: "SN-100" }],
      photos: [],
    };
    if (fn === "service_visit_day") {
      return {
        day: today,
        stops: [
          visit,
          {
            ...visit,
            id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa2",
            customerName: "Harbour Fitness",
            addressLine1: "4 Quay Street",
            city: "Norwich",
            postcode: "NR1 1AA",
            assignees: [{ id: "f3000000-0000-4000-8000-000000000003", name: "Christian", stopOrder: 2 }],
          },
        ],
      };
    }
    return visit;
  }
  if (fn === "service_visit_sheet") return { submitted: false };
  if (fn === "service_visit_upload_gate") return null;
  if (fn === "service_save_visit_sheet") {
    return { id: "dddddddd-dddd-4ddd-8ddd-ddddddddddd1", contactEmail: "desk@example.com", customerName: "Riverside Gym", orderNumber: "SO-00490" };
  }
  if (fn === "service_vans") return [{ id: "van-1", name: "BV70 ZTG · VW Crafter" }];
  if (fn === "service_visit_save") return "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1";
  if (fn === "service_visit_arrange" || fn === "service_visit_delete" || fn === "service_visit_set_progress") return null;
  if (fn === "service_visit_photo_allowed") return true;
  if (fn === "svc_set_route" || fn === "svc_set_site_point" || fn === "svc_set_plan_status" || fn === "svc_advance_plan") return null;
  if (fn === "svc_create_plan") return "eeeeeeee-eeee-4eee-8eee-eeeeeeeeeee1";
  if (fn === "svc_route_day") {
    return {
      resourceId: String(args?.p_resource ?? "f3000000-0000-4000-8000-000000000001"),
      day: String(args?.p_day ?? "2026-11-27").slice(0, 10),
      stops: [
        { id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1", siteId: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb1", stopOrder: 1, customerName: "Cambridge Gym", addressLine1: "1 Station Road", addressLine2: "", city: "Cambridge", postcode: "CB1 1AA", latitude: 52.205, longitude: 0.119, windowStart: null, windowEnd: null, durationMinutes: 45, status: "scheduled", visitType: "repair" },
        { id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa2", siteId: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb2", stopOrder: 2, customerName: "Norwich Gym", addressLine1: "4 Quay Street", addressLine2: "", city: "Norwich", postcode: "NR1 1AA", latitude: 52.628, longitude: 1.297, windowStart: "12:00", windowEnd: "15:00", durationMinutes: 45, status: "scheduled", visitType: "service" },
        { id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa3", siteId: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb3", stopOrder: 3, customerName: "Wisbech Gym", addressLine1: "2 Market Place", addressLine2: "", city: "Wisbech", postcode: "PE13 1AA", latitude: 52.666, longitude: 0.16, windowStart: "08:00", windowEnd: "09:30", durationMinutes: 45, status: "scheduled", visitType: "repair" },
        { id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa4", siteId: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb4", stopOrder: 4, customerName: "Ipswich Gym", addressLine1: "8 Arcade Street", addressLine2: "", city: "Ipswich", postcode: "IP1 1AA", latitude: 52.056, longitude: 1.148, windowStart: null, windowEnd: null, durationMinutes: 45, status: "scheduled", visitType: "service" },
        { id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa5", siteId: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb5", stopOrder: 5, customerName: "Lynn Gym", addressLine1: "10 High Street", addressLine2: "", city: "King's Lynn", postcode: "PE30 1AA", latitude: 52.755, longitude: 0.398, windowStart: null, windowEnd: null, durationMinutes: 45, status: "scheduled", visitType: "repair" },
        { id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa6", siteId: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb6", stopOrder: 6, customerName: "Bury Gym", addressLine1: "3 Abbeygate", addressLine2: "", city: "Bury St Edmunds", postcode: "IP33 1AA", latitude: 52.246, longitude: 0.712, windowStart: null, windowEnd: null, durationMinutes: 45, status: "scheduled", visitType: "service" },
        { id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa7", siteId: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb7", stopOrder: 7, customerName: "Ely Gym", addressLine1: "5 Market Street", addressLine2: "", city: "Ely", postcode: "CB7 4AA", latitude: 52.399, longitude: 0.262, windowStart: null, windowEnd: null, durationMinutes: 45, status: "scheduled", visitType: "repair" },
        { id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa8", siteId: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb8", stopOrder: 8, customerName: "Thetford Gym", addressLine1: "6 King Street", addressLine2: "", city: "Thetford", postcode: "IP24 1AA", latitude: 52.416, longitude: 0.749, windowStart: null, windowEnd: null, durationMinutes: 45, status: "scheduled", visitType: "service" },
      ],
    };
  }
  if (fn === "svc_list_plans") {
    return [
      { id: "eeeeeeee-eeee-4eee-8eee-eeeeeeeeeee1", customerName: "Harbour Fitness", postcode: "NR1 1AA", city: "Norwich", orderNumber: "SVC-PLAN-1", cadenceMonths: 6, startsOn: "2026-01-31", nextDueOn: "2026-12-15", endsOn: null, status: "active", installId: "11111111-1111-4111-8111-1111111111a1" },
      { id: "eeeeeeee-eeee-4eee-8eee-eeeeeeeeeee2", customerName: "Riverside Gym", postcode: "PE30 4JJ", city: "King's Lynn", orderNumber: "SVC-PLAN-2", cadenceMonths: 12, startsOn: "2026-02-01", nextDueOn: "2027-01-20", endsOn: null, status: "paused", installId: "11111111-1111-4111-8111-1111111111b2" },
    ];
  }
  if (fn === "svc_due_plans") {
    const days = Number(args?.p_days ?? 30);
    const rows = [
      { id: "eeeeeeee-eeee-4eee-8eee-eeeeeeeeeee1", customerName: "Harbour Fitness", postcode: "NR1 1AA", city: "Norwich", orderNumber: "SVC-PLAN-1", cadenceMonths: 6, startsOn: "2026-01-31", nextDueOn: "2026-12-15", endsOn: null, status: "active", installId: "11111111-1111-4111-8111-1111111111a1" },
      { id: "eeeeeeee-eeee-4eee-8eee-eeeeeeeeeee3", customerName: "Ely Gym", postcode: "CB7 4AA", city: "Ely", orderNumber: "SVC-PLAN-3", cadenceMonths: 12, startsOn: "2026-01-20", nextDueOn: "2027-01-20", endsOn: null, status: "active", installId: "11111111-1111-4111-8111-1111111111c3" },
    ];
    return days >= 60 ? rows : rows.slice(0, 1);
  }
  if (fn === "svc_eligible_installs") {
    return [
      { id: "11111111-1111-4111-8111-1111111111d4", orderNumber: "SVC-SOLD-1", customerName: "Example Gym", siteAddress: "4 Quay Street, Norwich, NR1 1AA", warrantyOption: "twice_yearly", cadenceMonths: 6, endOn: "2026-01-31", status: "completed", postcode: "NR1 1AA", ready: true },
    ];
  }
  if (fn === "svc_plan_prefill") {
    return {
      id: String(args?.p_plan ?? "eeeeeeee-eeee-4eee-8eee-eeeeeeeeeee1"),
      customerName: "Harbour Fitness",
      addressLine1: "4 Quay Street",
      addressLine2: "",
      city: "Norwich",
      postcode: "NR1 1AA",
      contactName: "Pat Example",
      contactPhone: "01603 000000",
      contactEmail: "desk@example.com",
      nextDueOn: "2026-12-15",
      orderNumber: "SVC-PLAN-1",
      cadenceMonths: 6,
      status: "active",
    };
  }
  if (fn === "radar_bulk_update") {
    const ids = Array.isArray(args?.p_ids) ? args.p_ids : [];
    return { updated: ids.length, skipped: 0 };
  }
  if (fn === "radar_owner_choices") {
    return [
      { id: USER_ID, full_name: "Alex Ives" },
      { id: "00000000-0000-4000-8000-000000000003", full_name: "Riley Hart" },
    ];
  }
  if (fn === "logistics_can_admin_spaces") return sessionProfile().role === "admin";
  if (fn === "logistics_list_sku_packages") {
    const search = String(args?.p_search ?? "").trim().toLowerCase();
    const missing = Boolean(args?.p_missing);
    const limit = Number(args?.p_limit ?? 50);
    const offset = Number(args?.p_offset ?? 0);
    const matched = FIXTURE_SKU_PACKAGES.filter((row) => {
      const haystack = `${row.sku} ${row.product_name} ${row.cin7_category}`.toLowerCase();
      if (search && !haystack.includes(search)) return false;
      if (!missing) return true;
      return row.length_cm == null || row.width_cm == null || row.height_cm == null || row.gross_weight_kg == null;
    });
    return { total: matched.length, rows: matched.slice(offset, offset + limit) };
  }
  return null;
}

function fixtureNeedsReviewQuote() {
  const line = {
    sku: "JF-KBR-3",
    productName: "3 tier kettlebell rack",
    category: "Rigs & Racks",
    qty: 1,
    unitWeightKg: 36,
  };
  const result = priceInstall({
    mode: "A",
    postcode: "PE30 4JJ",
    miles: 0,
    segment: "trade",
    lines: [line],
    table: [effortRowForSku({
      sku: line.sku,
      productName: line.productName,
      category: line.category,
      needsAssembly: null,
      crew: null,
      buildMinutes: null,
      effortClass: "rack",
      rackFamily: "Kettlebell rack (2-tier / 3-tier / S-Series)",
    })],
  });
  return {
    breakdown: result.breakdown,
    flags: result.flags,
    notice: result.notice,
    customerPrice: result.customerPrice,
    segment: "trade",
    markup: result.markup,
  };
}

function isoPlus(iso: string, days: number) {
  const date = new Date(`${iso}T12:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

function fixtureInstall(start: string, warranty: string, mine: boolean, status = "booked", stage = "booked") {
  const end = isoPlus(start, 2);
  return {
    id: stage === "ready" ? "11111111-1111-4111-8111-1111111111c3" : stage === "completed" ? "11111111-1111-4111-8111-1111111111d4" : mine ? "11111111-1111-4111-8111-1111111111a1" : "11111111-1111-4111-8111-1111111111b2",
    orderNumber: stage === "ready" ? "SO-1008" : stage === "completed" ? "SO-1009" : mine ? "EXAMPLE-00490" : "SO-1002",
    customerName: stage === "ready" ? "Harbour Gym" : stage === "completed" ? "Northside Fitness" : mine ? "Example Sports Centre" : "Northside Fitness",
    goodsNet: 49066.53,
    installPrice: 4743.62,
    warrantyOption: warranty === "none" ? null : warranty,
    warrantyPrice: warranty === "annual" ? 1895 : null,
    startOn: start,
    endOn: end,
    contactName: "Alex Example",
    contactEmail: stage === "booked" && !mine ? null : "alex.example@example.com",
    contactPhone: "01603 000000",
    siteAddress: "Example Road, Exampletown IP1 9ZZ",
    status,
    stage,
    needsCustomerEmail: stage === "booked" && !mine,
    access: {
      sentAt: stage === "booked" ? null : "2026-11-01T09:00:00Z",
      submittedAt: stage === "ready" || stage === "completed" ? "2026-11-02T09:00:00Z" : null,
      mediaCount: stage === "ready" || stage === "completed" ? 1 : 0,
      answers: stage === "ready" || stage === "completed" ? { groundFloor: true, dropZone: "Front car park" } : null,
      media: stage === "ready" || stage === "completed"
        ? [{ id: "media-1", mime: "image/svg+xml", kind: "photo", url: "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='120' height='120'%3E%3Crect width='120' height='120' fill='%23146336'/%3E%3C/svg%3E" }]
        : [],
    },
    bookingRepId: mine ? USER_ID : "00000000-0000-4000-8000-000000000003",
    bookingRepName: mine ? "Alex Ives" : "Riley Hart",
    proposalPath: mine ? "ops/proposal.docx" : null,
    serviceQuoteId: mine ? "svc-quote-1" : null,
    flags: { install: ["Needs review: HIDDEN-RACK"], service: [] },
    hqBuild: { personHours: 6, lines: [{ productName: "HIDDEN-PRODUCT", qty: 2, minutes: 40, crew: 2 }] },
    siteInstall: { days: 2, nights: 0, onSiteHours: 8 },
    crew: 2,
    vans: { size: "small", count: 1 },
    resources: [{ id: "res-lee", name: "Lee" }],
    lines: [{ sku: "HIDDEN-SKU", description: "HIDDEN-PRODUCT", qty: 2, category: "cardio", lineNet: 1000 }],
    cin7SaleId: "sale-1",
    cin7CustomerId: "customer-1",
  };
}

type Filter = { kind: "eq" | "neq" | "lte" | "null" | "notnull"; column: string; value?: unknown };

class FixtureQuery implements PromiseLike<{ data: unknown; error: null; count: number | null }> {
  private filters: Filter[] = [];
  private asSingle = false;
  private head = false;
  private write: Record<string, unknown> | null = null;
  private pending: Record<string, unknown> | null = null;
  private inserted: Record<string, unknown> | null = null;
  private removing = false;

  constructor(private table: string) {}

  select(_columns?: string, options?: { head?: boolean; count?: string }) {
    this.head = Boolean(options?.head);
    return this;
  }

  eq(column: string, value: unknown) {
    this.filters.push({ kind: "eq", column, value });
    return this;
  }

  neq(column: string, value: unknown) {
    this.filters.push({ kind: "neq", column, value });
    return this;
  }

  lte(column: string, value: unknown) {
    this.filters.push({ kind: "lte", column, value });
    return this;
  }

  is(column: string, value: unknown) {
    this.filters.push({ kind: value == null ? "null" : "eq", column, value });
    return this;
  }

  not(column: string, _operator: string, value: unknown) {
    this.filters.push({ kind: value == null ? "notnull" : "neq", column, value });
    return this;
  }

  or() {
    return this;
  }

  order() {
    return this;
  }

  limit() {
    return this;
  }

  upsert() {
    return this;
  }

  in() {
    return this;
  }

  maybeSingle() {
    this.asSingle = true;
    return this;
  }

  single() {
    this.asSingle = true;
    return this;
  }

  insert(values?: Record<string, unknown> | Record<string, unknown>[]) {
    if (values && this.table.startsWith("radar_") && this.table !== "radar_opportunity_list") {
      const rows = (Array.isArray(values) ? values : [values]).map((row) => ({ ...row }));
      const list = tables()[this.table];
      if (list) {
        for (const row of rows) {
          if (!row.id && this.table !== "radar_team_members") row.id = crypto.randomUUID();
          list.push(row);
        }
        this.inserted = rows[0] ?? null;
      }
      return this;
    }
    if (!values || !["pack_estimates", "sku_packages", "load_plans", "load_spaces"].includes(this.table)) {
      this.write = {};
      return this;
    }
    const rows = (Array.isArray(values) ? values : [values]).map((row) => ({ ...row }));
    if (this.table === "pack_estimates" || this.table === "load_plans") {
      for (const row of rows) {
        if (!row.id) row.id = crypto.randomUUID();
        if (this.table === "load_plans") {
          if (!row.created_at) row.created_at = new Date().toISOString();
          if (!row.updated_at) row.updated_at = row.created_at;
        }
        (this.table === "load_plans" ? fixtureLoadPlans : fixturePackEstimates).push(row);
      }
    } else if (this.table === "load_spaces") {
      for (const row of rows) FIXTURE_LOAD_SPACES.push(row as (typeof FIXTURE_LOAD_SPACES)[number]);
    } else {
      for (const row of rows) {
        if (row.id == null) row.id = FIXTURE_SKU_PACKAGES.reduce((max, item) => Math.max(max, Number(item.id) || 0), 0) + 1;
        FIXTURE_SKU_PACKAGES.push(row);
      }
    }
    this.inserted = rows[0] ?? null;
    return this;
  }

  update(values?: Record<string, unknown>) {
    if (this.table === "load_plans" || this.table === "load_spaces") {
      this.pending = values ?? {};
      return this;
    }
    if (values && ["sku_packages", "packing_settings", "pack_estimates", "customer_trade_details"].includes(this.table)) {
      for (const row of this.matched()) Object.assign(row, values);
      return this;
    }
    this.write = values ?? {};
    return this;
  }

  delete() {
    if (this.table.startsWith("radar_") && this.table !== "radar_opportunity_list") {
      this.removing = true;
      return this;
    }
    if (!["sku_packages", "pack_estimates"].includes(this.table)) return this;
    const doomed = new Set(this.matched());
    const list = tables()[this.table];
    if (!list) return this;
    for (let index = list.length - 1; index >= 0; index -= 1) {
      if (doomed.has(list[index]!)) list.splice(index, 1);
    }
    return this;
  }

  private matched() {
    return (tables()[this.table] ?? []).filter((row) => this.filters.every((filter) => {
      const value = row[filter.column];
      if (filter.kind === "eq") return value === filter.value;
      if (filter.kind === "neq") return value !== filter.value;
      if (filter.kind === "null") return value == null;
      if (filter.kind === "notnull") return value != null;
      if (filter.kind === "lte") return String(value ?? "") <= String(filter.value ?? "");
      return true;
    }));
  }

  then<TResult1 = { data: unknown; error: null; count: number | null }, TResult2 = never>(
    onfulfilled?: ((value: { data: unknown; error: null; count: number | null }) => TResult1 | PromiseLike<TResult1>) | null,
    onrejected?: ((reason: unknown) => TResult2 | PromiseLike<TResult2>) | null,
  ): PromiseLike<TResult1 | TResult2> {
    return Promise.resolve(this.result()).then(onfulfilled, onrejected);
  }

  private result() {
    if (this.pending) {
      for (const row of this.matched()) Object.assign(row, this.pending);
    }
    if (this.inserted) return { data: this.asSingle ? this.inserted : [this.inserted], error: null, count: 1 };
    let rows = tables()[this.table] ?? [];
    for (const filter of this.filters) {
      rows = rows.filter((row) => {
        const value = row[filter.column];
        if (filter.kind === "eq") return value === filter.value;
        if (filter.kind === "neq") return value !== filter.value;
        if (filter.kind === "null") return value == null;
        if (filter.kind === "notnull") return value != null;
        if (filter.kind === "lte") return String(value ?? "") <= String(filter.value ?? "");
        return true;
      });
    }
    if (this.head) return { data: null, error: null, count: rows.length };
    if (this.removing && this.table.startsWith("radar_")) {
      const doomed = new Set(rows);
      const list = tables()[this.table] ?? [];
      for (let index = list.length - 1; index >= 0; index -= 1) {
        if (doomed.has(list[index]!)) list.splice(index, 1);
      }
      return { data: rows, error: null, count: rows.length };
    }
    if (this.write) {
      if (this.table.startsWith("radar_")) {
        for (const row of rows) Object.assign(row, this.write);
      }
      return { data: rows, error: null, count: rows.length };
    }
    if (this.asSingle) return { data: rows[0] ?? null, error: null, count: null };
    return { data: rows, error: null, count: null };
  }
}

function fixtureAccessMime(path: string) {
  const ext = path.split(".").pop()?.toLowerCase() ?? "";
  if (ext === "mp4") return "video/mp4";
  if (ext === "mov") return "video/quicktime";
  if (ext === "png") return "image/png";
  if (ext === "webp") return "image/webp";
  if (ext === "heic") return "image/heic";
  if (ext === "pdf") return "application/pdf";
  return "image/jpeg";
}

function fixtureAccessBytes(path: string) {
  const ext = path.split(".").pop()?.toLowerCase() ?? "";
  if (ext === "pdf") return Uint8Array.from(Buffer.from("%PDF-1.4"));
  if (ext === "png") return Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  if (ext === "webp") return Uint8Array.from([...Buffer.from("RIFF"), 0, 0, 0, 0, ...Buffer.from("WEBP")]);
  if (ext === "mp4" || ext === "mov" || ext === "heic") {
    const bytes = new Uint8Array(16);
    bytes.set(Buffer.from("ftyp"), 4);
    bytes.set(Buffer.from(ext === "mov" ? "qt  " : ext === "heic" ? "heic" : "isom"), 8);
    return bytes;
  }
  return Buffer.from("/9j/2wBDAAYEBQYFBAYGBQYHBwYIChAKCgkJChQODwwQFxQYGBcUFhYaHSUfGhsjHBYWICwgIyYnKSopGR8tMC0oMCUoKSj/2wBDAQcHBwoIChMKChMoGhYaKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCj/wAARCAAMAAwDASIAAhEBAxEB/8QAFQABAQAAAAAAAAAAAAAAAAAAAAf/xAAUEAEAAAAAAAAAAAAAAAAAAAAA/8QAFQEBAQAAAAAAAAAAAAAAAAAABAb/xAAUEQEAAAAAAAAAAAAAAAAAAAAA/9oADAMBAAIRAxEAPwCZACpZ/9k=", "base64");
}

function fixtureAccessBytesUrl(path: string) {
  return `data:${fixtureAccessMime(path)};base64,${Buffer.from(fixtureAccessBytes(path)).toString("base64")}`;
}

export function createFixtureClient() {
  const client = {
    auth: {
      async getUser() {
        return { data: { user: { id: USER_ID, email: fixtureIdentity().email, factors: [] } }, error: null };
      },
      mfa: {
        async listFactors() {
          return { data: { all: [], totp: [], phone: [], webauthn: [], recovery_code: [] }, error: null };
        },
        async enroll() {
          return { data: null, error: { message: "fixture" } };
        },
        async unenroll() {
          return { data: { id: "fixture" }, error: null };
        },
        async challenge() {
          return { data: null, error: { message: "fixture" } };
        },
        async verify() {
          return { data: null, error: { message: "fixture" } };
        },
        async getAuthenticatorAssuranceLevel() {
          return { data: { currentLevel: "aal1", nextLevel: "aal1", currentAuthenticationMethods: [] }, error: null };
        },
        recoveryCodes: {
          async getStatus() {
            return { data: null, error: { message: "none", code: "mfa_factor_not_found" } };
          },
          async generate() {
            return { data: null, error: { message: "off", code: "mfa_recovery_codes_enroll_not_enabled" } };
          },
          async verify() {
            return { data: null, error: { message: "off", code: "mfa_recovery_codes_verify_not_enabled" } };
          },
          async regenerate() {
            return { data: null, error: { message: "off", code: "mfa_recovery_codes_enroll_not_enabled" } };
          },
          async unenroll() {
            return { data: { id: "fixture" }, error: null };
          },
        },
      },
      admin: {
        async inviteUserByEmail() {
          return { data: { user: { id: USER_ID } }, error: null };
        },
      },
    },
    from(table: string) {
      return new FixtureQuery(table);
    },
    schema() {
      return { from: (table: string) => new FixtureQuery(table) };
    },
    async rpc(fn: string, args?: Record<string, unknown>) {
      try {
        return { data: rpcData(fn, args), error: null };
      } catch (error) {
        return { data: null, error: { message: error instanceof Error ? error.message : "app: Could not do that." } };
      }
    },
    storage: {
      from(bucket: string) {
        return {
          async upload() {
            return { data: { path: "proposal.docx" }, error: null };
          },
          async createSignedUrl(path: string) {
            if (bucket === "access-media" || bucket === "insurance" || bucket === "job-sheets") return { data: { signedUrl: fixtureAccessBytesUrl(path) }, error: null };
            return { data: { signedUrl: `https://jqdhkrlopmgbwbjebgxy.supabase.co/storage/v1/object/sign/service-proposals/${path}?token=fixture` }, error: null };
          },
          async createSignedUploadUrl(path: string) {
            return { data: { path, token: "fixture", signedUrl: "/api/access/media/fixture-upload" }, error: null };
          },
          async info(path: string) {
            return { data: { size: 128, contentType: fixtureAccessMime(path) }, error: null };
          },
          async remove() {
            return { data: [], error: null };
          },
        };
      },
    },
  };
  return client as unknown as SupabaseClient;
}
