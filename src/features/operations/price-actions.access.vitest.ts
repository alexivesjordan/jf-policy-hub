import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

const calls = vi.hoisted(() => ({ quote: 0 }));

vi.mock("@/lib/auth", () => ({
  requireSalesUser: async () => ({ id: "user-1", first_name: "Alex", full_name: "Alex Ives", workspace_role: "member" }),
  getCurrentProfile: async () => null,
  requireOperationsUser: async () => {
    throw new Error("not used");
  },
}));

vi.mock("@/lib/cin7/client", () => ({
  cin7IsConnected: () => false,
  getCin7Client: () => ({
    getQuote: async () => {
      calls.quote += 1;
      return null;
    },
  }),
  loadCin7BookingDetails: async () => null,
}));

vi.mock("next/cache", () => ({ revalidatePath: () => undefined }));

import { priceSalesOrder } from "@/features/operations/price-actions";

function fields(extra: Record<string, string> = {}) {
  const data = new FormData();
  data.set("quoteNumber", "SO-1");
  data.set("segment", "trade");
  data.set("mode", "jordan");
  for (const [key, value] of Object.entries(extra)) data.set(key, value);
  return data;
}

const answered = {
  accessGround: "yes",
  accessParking: "no",
  accessPoint: "double_door",
  accessOtherMode: "none",
  accessKitBolted: "no",
};

describe("priceSalesOrder access gate", () => {
  beforeEach(() => {
    calls.quote = 0;
  });

  it("refuses a Jordan quote until the access answers are present", async () => {
    const result = await priceSalesOrder(null, fields());
    expect(result.ok).toBe(false);
    expect(result.message).toBe("Answer access questions to quote");
    expect(calls.quote).toBe(0);
  });

  it("refuses a subcontractor quote the same way", async () => {
    const result = await priceSalesOrder(null, fields({ mode: "subcontractor" }));
    expect(result.ok).toBe(false);
    expect(result.message).toBe("Answer access questions to quote");
    expect(calls.quote).toBe(0);
  });

  it("goes on to load the order once every required answer is present", async () => {
    const result = await priceSalesOrder(null, fields(answered));
    expect(calls.quote).toBe(1);
    expect(result.message).not.toBe("Answer access questions to quote");
  });
});
