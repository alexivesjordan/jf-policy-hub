import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  applyQuoteList,
  defaultQuoteListQuery,
  parseQuoteListQuery,
  quoteListHref,
  quoteTypeLabel,
  resolveQuoteAssignees,
  type QuoteListRow,
} from "@/features/sales/quote-list";

const nik = "11111111-1111-4111-8111-111111111111";
const aislin = "22222222-2222-4222-8222-222222222222";

function row(overrides: Partial<QuoteListRow> = {}): QuoteListRow {
  return {
    id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
    orderNumber: "SO-1001",
    customerName: "North Gym",
    orderValue: 12000,
    installPrice: 1800,
    orderWeight: 240,
    createdAt: "2026-11-02T10:00:00.000Z",
    status: "quoted",
    assigneeId: nik,
    assigneeName: "Nik",
    installId: null,
    kind: "install",
    source: "install",
    ...overrides,
  };
}

describe("quote list filters", () => {
  const rows = [
    row(),
    row({
      id: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",
      orderNumber: "SO-1002",
      customerName: "South Gym",
      createdAt: "2026-12-01T10:00:00.000Z",
      status: "form_sent",
      assigneeId: aislin,
      assigneeName: "Aislin",
      installId: "cccccccc-cccc-4ccc-8ccc-cccccccccccc",
    }),
    row({
      id: "dddddddd-dddd-4ddd-8ddd-dddddddddddd",
      orderNumber: "SO-1003",
      customerName: "Old Gym",
      createdAt: "2026-10-01T10:00:00.000Z",
      status: "expired",
      assigneeId: nik,
      assigneeName: "Nik",
    }),
  ];

  it("shows every rep's quotes until a filter is applied", () => {
    const applied = applyQuoteList(rows, defaultQuoteListQuery());
    expect(applied.total).toBe(3);
    expect(applied.rows.map((item) => item.assigneeName)).toEqual(["Aislin", "Nik", "Nik"]);
  });

  it("filters by assignee, status, and create date", () => {
    const query = resolveQuoteAssignees({
      ...defaultQuoteListQuery(),
      assignee: ["me"],
      status: ["quoted", "expired"],
      from: "2026-11-01",
      to: "2026-11-30",
      q: "north",
    }, nik);
    const applied = applyQuoteList(rows, query);
    expect(applied.rows.map((item) => item.orderNumber)).toEqual(["SO-1001"]);
  });

  it("opens a booked row on the install and an open quote on the quote", () => {
    expect(quoteListHref(rows[0]!)).toBe("/sales/quotes/aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa");
    expect(quoteListHref(rows[1]!)).toBe("/sales/installs/cccccccc-cccc-4ccc-8ccc-cccccccccccc");
  });

  it("reads the list query from the address bar", () => {
    const query = parseQuoteListQuery({ q: "SO-1", status: "quoted,form_sent", assignee: "me", kind: "install,ppm", from: "2026-11-01", sort: "customer_name" }, 50);
    expect(query).toMatchObject({ q: "SO-1", status: ["quoted", "form_sent"], assignee: ["me"], kind: ["install", "ppm"], from: "2026-11-01", sort: "customer_name", size: 50 });
  });

  it("filters and labels quote type", () => {
    const rows = [
      row({ kind: "install" }),
      row({ id: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb", orderNumber: "SO-2002", kind: "ppm", source: "service" }),
      row({ id: "cccccccc-cccc-4ccc-8ccc-cccccccccccc", orderNumber: "SO-2003", kind: "combined" }),
    ];
    const applied = applyQuoteList(rows, { ...defaultQuoteListQuery(), kind: ["ppm", "combined"], sort: "quote_type", dir: "asc" });
    expect(applied.rows.map((item) => item.orderNumber)).toEqual(["SO-2003", "SO-2002"]);
    expect(quoteTypeLabel("install")).toBe("Install");
    expect(quoteTypeLabel("ppm")).toBe("PPM & Warranty");
    expect(quoteTypeLabel("combined")).toBe("Install, PPM & Warranty");
  });

  it("lets every sales reader see the board", () => {
    const sql = readFileSync(path.join(process.cwd(), "supabase/migrations/20261215140000_sales_quote_board.sql"), "utf8");
    const board = sql.slice(sql.indexOf("function public.sales_quote_board"), sql.indexOf("function public.sales_quote_read"));
    expect(sql).toContain("public.workspace_can('sales', 'view')");
    expect(board).toContain("perform ops.sales_quote_can_read()");
    expect(board).not.toContain("created_by = auth.uid()");
    expect(sql).toContain("revoke all on function public.sales_quote_board() from public, anon");
    expect(sql).toContain("set search_path = ops, public");
    expect(sql).toContain("customer_name = nullif(btrim(payload->>'customerName'), '')");
  });
});
