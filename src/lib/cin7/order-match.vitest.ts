import { describe, expect, it } from "vitest";
import { readCin7Sale, type Cin7Getter } from "./read-sale";

const exactId = "11111111-1111-4111-8111-111111111111";
const otherId = "22222222-2222-4222-8222-222222222222";

describe("Cin7 sale order match", () => {
  it("does not accept a sale whose order number only contains the search", async () => {
    const calls: string[] = [];
    const get: Cin7Getter = async (path, query) => {
      calls.push(`${path}?${new URLSearchParams(query).toString()}`);
      if (path !== "saleList") throw new Error("sale should not be loaded");
      return {
        Total: 2,
        SaleList: [
          { SaleID: otherId, OrderNumber: "SO-003860" },
          { SaleID: exactId, OrderNumber: "XSO-00386" },
        ],
      };
    };
    await expect(readCin7Sale("SO-00386", get)).resolves.toBeNull();
    expect(calls).toEqual(["saleList?Search=SO-00386&Page=1&Limit=100"]);
  });

  it("keeps the exact order when the list also contains a longer number", async () => {
    const saleIds: string[] = [];
    const get: Cin7Getter = async (path, query) => {
      if (path === "saleList") {
        return {
          Total: 2,
          SaleList: [
            { SaleID: otherId, OrderNumber: "SO-003860" },
            { SaleID: exactId, OrderNumber: "so-00386" },
          ],
        };
      }
      if (path === "sale") {
        saleIds.push(query.ID ?? "");
        return {
          ID: query.ID,
          Customer: "Sample Gym",
          Order: {
            SaleOrderNumber: "SO-00386",
            Lines: [{ SKU: "JF-1", Name: "Bench", Quantity: 1, Total: 10, Tax: 0 }],
            TotalBeforeTax: 10,
            Tax: 0,
            Total: 10,
          },
        };
      }
      if (path === "product") return { Products: [{ SKU: "JF-1", Name: "Bench" }] };
      return {};
    };
    const quote = await readCin7Sale("SO-00386", get);
    expect(quote?.number).toBe("SO-00386");
    expect(saleIds).toEqual([exactId]);
  });
});
