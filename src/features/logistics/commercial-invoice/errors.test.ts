import { describe, expect, it } from "vitest";
import { clientError } from "./errors";

const fallback = "Cin7 lookup failed.";

describe("commercial invoice lookup errors", () => {
  it.each([
    "SO-00871 is still a quote in Cin7. Authorise the order first.",
    "SO-00871 has no currency.",
    "SO-00871 has no buyer address.",
    "SO-00871 has no destination country in Cin7.",
    "More than one Cin7 sale has that order number.",
  ])("shows %s", (message) => {
    expect(clientError(new Error(message), fallback)).toBe(message);
    expect(clientError(message, fallback)).toBe(message);
  });

  it("hides unknown, upstream, and database failures", () => {
    expect(clientError(new Error("connect ECONNREFUSED inventory.dearsystems.com"), fallback)).toBe(fallback);
    expect(clientError(new Error("Unexpected token < in JSON at position 0"), fallback)).toBe(fallback);
    expect(clientError(new Error("TypeError: fetch failed\n    at lookup (route.ts:41:15)"), fallback)).toBe(fallback);
    expect(clientError("getaddrinfo ENOTFOUND inventory.dearsystems.com", fallback)).toBe(fallback);
    expect(clientError(new Error("SO-00871 has no buyer address. See https://inventory.example/sale"), fallback)).toBe(fallback);
    expect(clientError(new Error("app: duplicate key value violates unique constraint"), fallback)).toBe(fallback);
    expect(clientError(new Error("app: column buyer does not exist"), fallback)).toBe(fallback);
  });
});
