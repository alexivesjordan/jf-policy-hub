import { emptyLabour, formatQuoteNumber, type LabourHours } from "@/lib/fabrications/types";
import { priceQuote } from "@/lib/fabrications/pricing";
import { firstShopStage } from "@/lib/fabrications/routing";
import type { FabEvent, FabJob, FabNote, FabQuote, FabResource } from "./model";

type Store = {
  seq: number;
  quotes: FabQuote[];
  jobs: FabJob[];
  events: Record<string, FabEvent[]>;
  notes: Record<string, FabNote[]>;
  bookings: { id: string; job_id: string; resource_id: string; starts_on: string; ends_on: string; status: string; priority: string }[];
  emails: { kind: string; recipient: string; status: string }[];
};

const RESOURCES: FabResource[] = [
  { id: "fab-adrian", name: "Adrian", resourceType: "fabricator" },
  { id: "fab-steve", name: "Steve", resourceType: "fabricator" },
  { id: "coat-lewis", name: "Lewis Beale", resourceType: "installer" },
  { id: "coat-christian", name: "Christian Brown", resourceType: "installer" },
];

function labour(partial: Partial<Record<keyof LabourHours, Partial<LabourHours[keyof LabourHours]>>>): LabourHours {
  const next = emptyLabour();
  for (const [work, bands] of Object.entries(partial)) {
    Object.assign(next[work as keyof LabourHours], bands);
  }
  return next;
}

function seed(): Store {
  const materials = [{ id: "m1", description: "Box section", qty: 4, unitCost: 12.5 }];
  const fabLabour = labour({ workshop: { normal: 3, saturday_t15: 2 }, folding: { normal: 1 } });
  const coatLabour = labour({ paint: { normal: 2 } });
  const q1Totals = priceQuote({ category: "fabrication_coating", labour: fabLabour, materials, extrasNotAllowedFor: 10 });
  const q2Totals = priceQuote({ category: "coating", labour: coatLabour, materials: [{ id: "m2", description: "MISC", qty: 1, unitCost: 20, misc: true }], extrasNotAllowedFor: 0 });
  const quotes: FabQuote[] = [
    {
      id: "quote-1",
      quote_number: "JFQ-0001",
      quoted_by_name: "Alex Ives",
      quoted_on: "2026-12-18",
      customer_name: "Example Gym Ltd",
      customer_email: "buyer@example.com",
      po_number: null,
      jordan_ref: null,
      description: "Cable crossover frame",
      promised_on: "2026-12-24",
      priority: "high",
      notes: null,
      category: "fabrication_coating",
      job_kind: "external",
      status: "sent",
      labour: fabLabour,
      materials,
      extras_not_allowed_for: 10,
      totals: q1Totals,
      pricing_strategy: "workbook-costings",
      sent_at: "2026-12-18T10:00:00Z",
      converted_job_id: null,
    },
    {
      id: "quote-2",
      quote_number: "JFQ-0002",
      quoted_by_name: "Alex Ives",
      quoted_on: "2026-12-19",
      customer_name: "Internal fitness",
      customer_email: null,
      po_number: "PO-100",
      jordan_ref: "JF-22",
      description: "Recoat rack uprights",
      promised_on: "2026-12-23",
      priority: "urgent",
      notes: null,
      category: "coating",
      job_kind: "internal",
      status: "approved",
      labour: coatLabour,
      materials: [{ id: "m2", description: "MISC", qty: 1, unitCost: 20, misc: true }],
      extras_not_allowed_for: 0,
      totals: q2Totals,
      pricing_strategy: "workbook-costings",
      sent_at: null,
      converted_job_id: "job-2",
    },
  ];
  quotes[1]!.status = "converted";
  const jobs: FabJob[] = [
    {
      id: "job-2",
      quote_id: "quote-2",
      quote_number: "JFQ-0002",
      customer_name: "Internal fitness",
      customer_email: null,
      po_number: "PO-100",
      jordan_ref: "JF-22",
      description: "Recoat rack uprights",
      promised_on: "2026-12-23",
      priority: "urgent",
      notes: null,
      category: "coating",
      job_kind: "internal",
      stage: "coating",
      assignee_resource_id: "coat-lewis",
      snapshot: quotes[1],
      handover_confirmed_at: null,
      handover_confirmed_by: null,
      ready_email_sent_at: null,
    },
    {
      id: "job-3",
      quote_id: "quote-3",
      quote_number: "JFQ-0003",
      customer_name: "Example Studio",
      customer_email: "studio@example.com",
      po_number: null,
      jordan_ref: null,
      description: "Wall rig",
      promised_on: "2026-12-22",
      priority: "normal",
      notes: null,
      category: "fabrication",
      job_kind: "external",
      stage: "fabrication",
      assignee_resource_id: "fab-adrian",
      snapshot: {},
      handover_confirmed_at: null,
      handover_confirmed_by: null,
      ready_email_sent_at: null,
    },
    {
      id: "job-5",
      quote_id: "quote-5",
      quote_number: "JFQ-0005",
      customer_name: "Example Gym Ltd",
      customer_email: "buyer@example.com",
      po_number: null,
      jordan_ref: null,
      description: "Rig uprights",
      promised_on: "2026-12-24",
      priority: "normal",
      notes: null,
      category: "fabrication_coating",
      job_kind: "external",
      stage: "fabrication",
      assignee_resource_id: "fab-adrian",
      snapshot: {},
      handover_confirmed_at: null,
      handover_confirmed_by: null,
      ready_email_sent_at: null,
    },
    {
      id: "job-4",
      quote_id: "quote-4",
      quote_number: "JFQ-0004",
      customer_name: "Example Gym Ltd",
      customer_email: "buyer@example.com",
      po_number: null,
      jordan_ref: null,
      description: "Dip station",
      promised_on: "2026-12-21",
      priority: "high",
      notes: null,
      category: "fabrication_coating",
      job_kind: "external",
      stage: "handover_area",
      assignee_resource_id: "coat-christian",
      snapshot: {},
      handover_confirmed_at: "2026-12-21T15:00:00Z",
      handover_confirmed_by: "fixture",
      ready_email_sent_at: null,
    },
  ];
  return {
    seq: 4,
    quotes,
    jobs,
    events: {
      "job-2": [{ id: "e1", from_stage: "materials_ordered", to_stage: "coating", note: null, created_at: "2026-12-19T09:00:00Z" }],
      "job-4": [{ id: "e2", from_stage: "coating", to_stage: "handover_area", note: "Placed in handover area", created_at: "2026-12-21T15:00:00Z" }],
    },
    notes: { "job-3": [{ id: "n1", body: "Check upright length", created_at: "2026-12-20T11:00:00Z" }] },
    bookings: [{ id: "b1", job_id: "job-2", resource_id: "coat-lewis", starts_on: "2026-12-23", ends_on: "2026-12-23", status: "in_progress", priority: "urgent" }],
    emails: [],
  };
}

function store(): Store {
  const g = globalThis as { __jfFabStore?: Store };
  if (!g.__jfFabStore) g.__jfFabStore = seed();
  return g.__jfFabStore;
}

export function fixtureResources() {
  return RESOURCES;
}

export function fixtureBoard() {
  const s = store();
  return { quotes: s.quotes, jobs: s.jobs, resources: RESOURCES };
}

export function fixtureQuote(id: string) {
  return store().quotes.find((quote) => quote.id === id || quote.quote_number === id) ?? null;
}

export function fixtureJob(id: string) {
  const s = store();
  const job = s.jobs.find((row) => row.id === id) ?? null;
  if (!job) return null;
  return { job, events: s.events[job.id] ?? [], notes: s.notes[job.id] ?? [], bookings: s.bookings.filter((row) => row.job_id === job.id) };
}

export function fixtureSaveQuote(input: Partial<FabQuote> & { labour: LabourHours; materials: FabQuote["materials"] }) {
  const s = store();
  const totals = priceQuote({
    category: input.category ?? "fabrication",
    labour: input.labour,
    materials: input.materials,
    extrasNotAllowedFor: input.extras_not_allowed_for ?? 0,
  });
  if (input.id) {
    const existing = s.quotes.find((quote) => quote.id === input.id);
    if (!existing) throw new Error("app: That quote was not found.");
    Object.assign(existing, input, { totals });
    return existing;
  }
  s.seq += 1;
  const quote: FabQuote = {
    id: `quote-${s.seq}`,
    quote_number: formatQuoteNumber(s.seq),
    quoted_by_name: input.quoted_by_name || "Alex Ives",
    quoted_on: input.quoted_on || new Date().toISOString().slice(0, 10),
    customer_name: input.customer_name || "",
    customer_email: input.customer_email ?? null,
    po_number: input.po_number ?? null,
    jordan_ref: input.jordan_ref ?? null,
    description: input.description || "",
    promised_on: input.promised_on ?? null,
    priority: input.priority ?? "normal",
    notes: input.notes ?? null,
    category: input.category ?? "fabrication",
    job_kind: input.job_kind ?? "external",
    status: "draft",
    labour: input.labour,
    materials: input.materials,
    extras_not_allowed_for: input.extras_not_allowed_for ?? 0,
    totals,
    pricing_strategy: "workbook-costings",
    sent_at: null,
    converted_job_id: null,
  };
  s.quotes.unshift(quote);
  return quote;
}

export function fixtureApprove(id: string, po: string, note: string, promised: string) {
  const quote = fixtureQuote(id);
  if (!quote) throw new Error("app: That quote was not found.");
  quote.status = "approved";
  if (po) quote.po_number = po;
  if (promised) quote.promised_on = promised;
  quote.notes = note || quote.notes;
  return quote;
}

export function fixtureConvert(id: string) {
  const s = store();
  const quote = fixtureQuote(id);
  if (!quote) throw new Error("app: That quote was not found.");
  if (quote.converted_job_id) return s.jobs.find((job) => job.id === quote.converted_job_id)!;
  if (quote.status !== "approved") throw new Error("app: Approve the quote before converting it.");
  const job: FabJob = {
    id: `job-${quote.id}`,
    quote_id: quote.id,
    quote_number: quote.quote_number,
    customer_name: quote.customer_name,
    customer_email: quote.customer_email,
    po_number: quote.po_number,
    jordan_ref: quote.jordan_ref,
    description: quote.description,
    promised_on: quote.promised_on,
    priority: quote.priority,
    notes: quote.notes,
    category: quote.category,
    job_kind: quote.job_kind,
    stage: firstShopStage(quote.category),
    assignee_resource_id: null,
    snapshot: quote,
    handover_confirmed_at: null,
    handover_confirmed_by: null,
    ready_email_sent_at: null,
  };
  s.jobs.unshift(job);
  quote.status = "converted";
  quote.converted_job_id = job.id;
  s.events[job.id] = [{ id: `e-${job.id}`, from_stage: "approved", to_stage: job.stage, note: "Converted from quote", created_at: new Date().toISOString() }];
  return job;
}

export function fixtureBookings() {
  return store().bookings;
}

export function fixtureAssign(jobId: string, resourceId: string) {
  const s = store();
  const job = s.jobs.find((row) => row.id === jobId);
  if (!job) throw new Error("app: That job was not found.");
  const resource = RESOURCES.find((row) => row.id === resourceId);
  if (job.stage === "fabrication" && resource?.resourceType !== "fabricator") {
    throw new Error("app: Assign a fabricator.");
  }
  if (job.stage === "coating" && resource?.resourceType !== "installer") {
    throw new Error("app: Assign Lewis or Christian.");
  }
  job.assignee_resource_id = resourceId;
  if (job.stage === "coating") {
    for (const booking of s.bookings) {
      if (booking.job_id === jobId && (booking.status === "scheduled" || booking.status === "in_progress")) {
        booking.status = "cancelled";
      }
    }
    s.bookings.push({
      id: `b-${jobId}-${resourceId}-${s.bookings.length}`,
      job_id: jobId,
      resource_id: resourceId,
      starts_on: job.promised_on || new Date().toISOString().slice(0, 10),
      ends_on: job.promised_on || new Date().toISOString().slice(0, 10),
      status: "scheduled",
      priority: job.priority,
    });
  }
  return job;
}

export function fixtureMove(jobId: string, stage: FabJob["stage"], note: string, handover: boolean) {
  const s = store();
  const job = s.jobs.find((row) => row.id === jobId);
  if (!job) throw new Error("app: That job was not found.");
  if (stage === "handover_area" && !handover) throw new Error("app: Confirm the item is in the powder coating handover area.");
  const from = job.stage;
  if (stage === "coating" && job.assignee_resource_id) {
    const assignee = RESOURCES.find((row) => row.id === job.assignee_resource_id);
    if (assignee?.resourceType === "fabricator") job.assignee_resource_id = null;
  }
  job.stage = stage;
  if (stage === "coating" && job.assignee_resource_id) {
    const assignee = RESOURCES.find((row) => row.id === job.assignee_resource_id);
    if (assignee?.resourceType !== "fabricator") {
      for (const booking of s.bookings) {
        if (booking.job_id === jobId && booking.status === "scheduled") booking.status = "in_progress";
      }
    }
  }
  if (stage === "handover_area") {
    job.handover_confirmed_at = new Date().toISOString();
    job.handover_confirmed_by = "fixture";
  }
  s.events[jobId] = [...(s.events[jobId] ?? []), { id: `e-${Date.now()}`, from_stage: from, to_stage: stage, note, created_at: new Date().toISOString() }];
  return job;
}

export function fixtureNote(jobId: string, body: string) {
  const s = store();
  s.notes[jobId] = [...(s.notes[jobId] ?? []), { id: `n-${Date.now()}`, body, created_at: new Date().toISOString() }];
}

export function fixtureMarkSent(id: string, recipient: string, status: string) {
  const quote = fixtureQuote(id);
  if (quote && quote.status === "draft") quote.status = "sent";
  if (quote) quote.sent_at = new Date().toISOString();
  store().emails.push({ kind: "quote", recipient, status });
}

export function fixtureMarkReady(jobId: string, recipient: string, status: string) {
  const job = store().jobs.find((row) => row.id === jobId);
  if (!job) throw new Error("app: That job was not found.");
  if (job.ready_email_sent_at) throw new Error("app: The ready-to-collect email was already sent.");
  job.ready_email_sent_at = new Date().toISOString();
  store().emails.push({ kind: "ready_to_collect", recipient, status });
}

export function fixtureConflicts(resourceId: string, day: string) {
  const hits: { kind: string; label: string; href: string | null }[] = [];
  if (resourceId === "fab-steve" && day === "2026-12-22") hits.push({ kind: "leave", label: "annual", href: null });
  for (const booking of store().bookings) {
    if (booking.resource_id === resourceId && booking.status !== "done" && booking.status !== "cancelled" && day >= booking.starts_on && day <= booking.ends_on) {
      const job = store().jobs.find((row) => row.id === booking.job_id);
      hits.push({ kind: "powder_coating", label: job?.quote_number ?? "PC", href: job ? `/fabrications/jobs/${job.id}` : null });
    }
  }
  if (resourceId === "coat-lewis" && day === "2026-12-23") hits.push({ kind: "service", label: "Example Gym", href: "/service" });
  return hits;
}
