import { describe, expect, it } from "vitest";
import {
  autofillBuyerTax,
  rememberCustomerTrade,
  soleCustomer,
  tradeDetailsToWrite,
  type TradeDb,
} from "./trade-details";

const customerId = "22222222-2222-4222-8222-222222222222";

describe("customer trade details", () => {
  it("prefers saved VAT and EORI, then Cin7, then the last invoice", () => {
    const history = [{ name: "Holohan Fitness ULC", vat: "IE-OLD", eori: "IE-OLD-EORI" }];
    expect(autofillBuyerTax({
      customerName: "Holohan Fitness ULC",
      cin7Vat: "IE-CIN7",
      saved: { vat: "IE3638889AH", eori: "IE3638889AH" },
      history,
    })).toEqual({ vat: "IE3638889AH", eori: "IE3638889AH" });
    expect(autofillBuyerTax({
      customerName: "Holohan Fitness ULC",
      cin7Vat: "IE-CIN7",
      saved: { vat: null, eori: "  " },
      history,
    })).toEqual({ vat: "IE-CIN7", eori: "IE-OLD-EORI" });
    expect(autofillBuyerTax({
      customerName: "Holohan Fitness ULC",
      cin7Vat: "",
      saved: null,
      history,
    })).toEqual({ vat: "IE-OLD", eori: "IE-OLD-EORI" });
  });

  it("writes only when the entered VAT or EORI is new or changed", () => {
    expect(tradeDetailsToWrite(null, { vat: "  ", eori: "" })).toBeNull();
    expect(tradeDetailsToWrite(null, { vat: "IE3638889AH", eori: "" })).toEqual({ vat: "IE3638889AH", eori: null });
    expect(tradeDetailsToWrite(
      { vat: "IE3638889AH", eori: "IE3638889AH" },
      { vat: "IE3638889AH", eori: "IE3638889AH" },
    )).toBeNull();
    expect(tradeDetailsToWrite(
      { vat: "IE3638889AH", eori: "IE3638889AH" },
      { vat: "IE3638889AH", eori: "IE3638889AH001" },
    )).toEqual({ vat: "IE3638889AH", eori: "IE3638889AH001" });
    expect(tradeDetailsToWrite(
      { vat: "IE3638889AH", eori: "IE3638889AH" },
      { vat: "", eori: "" },
    )).toEqual({ vat: null, eori: null });
  });

  it("saves a new or changed pair and leaves an unchanged pair alone", async () => {
    const state: { row: { vat_number: string | null; eori_number: string | null; customer_name: string } | null; writes: string[] } = {
      row: null,
      writes: [],
    };
    const db: TradeDb = {
      schema: () => ({
        from: () => ({
          select: () => ({
            eq: () => ({
              maybeSingle: async () => ({ data: state.row, error: null }),
            }),
          }),
          insert: async (values) => {
            state.writes.push("insert");
            state.row = values as typeof state.row;
            return { data: null, error: null };
          },
          update: (values) => ({
            eq: async () => {
              state.writes.push("update");
              state.row = { ...state.row!, ...(values as object) };
              return { data: null, error: null };
            },
          }),
        }),
      }),
    };
    await rememberCustomerTrade(db, { customerId, customerName: "Holohan Fitness ULC'", vat: "IE1", eori: "" });
    expect(state.writes).toEqual(["insert"]);
    expect(state.row).toMatchObject({ customer_name: "Holohan Fitness ULC'", vat_number: "IE1", eori_number: null });
    await rememberCustomerTrade(db, { customerId, customerName: "Holohan Fitness ULC'", vat: "IE1", eori: "" });
    expect(state.writes).toEqual(["insert"]);
    await rememberCustomerTrade(db, { customerId, customerName: "Holohan Fitness ULC'", vat: "IE1", eori: "IE1EORI" });
    expect(state.writes).toEqual(["insert", "update"]);
    expect(state.row?.eori_number).toBe("IE1EORI");
    await rememberCustomerTrade(db, { customerId: "not-a-cin7-id", customerName: "Holohan Fitness ULC'", vat: "IE9", eori: "IE9" });
    expect(state.writes).toEqual(["insert", "update"]);
  });

  it("uses one Cin7 customer id when every order is that customer", () => {
    expect(soleCustomer([
      { customerId: customerId.toUpperCase(), customerName: "Holohan Fitness ULC" },
      { customerId, customerName: "Holohan Fitness ULC" },
    ])).toEqual({ id: customerId, name: "Holohan Fitness ULC" });
    expect(soleCustomer([
      { customerId, customerName: "Holohan Fitness ULC" },
      { customerId: "33333333-3333-4333-8333-333333333333", customerName: "Other Gym" },
    ])).toBeNull();
    expect(soleCustomer([{ customerId: "", customerName: "Holohan Fitness ULC" }])).toBeNull();
  });
});
