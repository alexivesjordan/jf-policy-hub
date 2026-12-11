// @vitest-environment happy-dom
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";
import { CommercialInvoiceWorkspace } from "@/components/logistics/commercial-invoice-workspace";
import { friendlyFetchError, LOOKUP_NETWORK_ERROR } from "./lookup-error";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

describe("lookup network errors", () => {
  it("replaces a browser fetch failure with a retry line", () => {
    expect(friendlyFetchError(new TypeError("Failed to fetch"), "Order lookup failed.", LOOKUP_NETWORK_ERROR)).toBe(LOOKUP_NETWORK_ERROR);
    expect(friendlyFetchError(new TypeError("Load failed"), "Order lookup failed.", LOOKUP_NETWORK_ERROR)).toBe(LOOKUP_NETWORK_ERROR);
    expect(friendlyFetchError(new TypeError("NetworkError when attempting to fetch resource."), "Order lookup failed.", LOOKUP_NETWORK_ERROR)).toBe(LOOKUP_NETWORK_ERROR);
    expect(friendlyFetchError(new Error("SO-01435 is still a quote in Cin7. Authorise the order first."), "Order lookup failed.", LOOKUP_NETWORK_ERROR))
      .toBe("SO-01435 is still a quote in Cin7. Authorise the order first.");
  });

  const mounted: Root[] = [];

  afterEach(() => {
    mounted.splice(0).forEach((root) => act(() => root.unmount()));
    vi.unstubAllGlobals();
    document.body.innerHTML = "";
  });

  it("shows the retry line when retrieve orders cannot reach the server", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => {
      throw new TypeError("Failed to fetch");
    }));
    const host = document.createElement("div");
    document.body.appendChild(host);
    const root = createRoot(host);
    mounted.push(root);
    act(() => {
      root.render(createElement(CommercialInvoiceWorkspace, {}));
    });
    const orders = host.querySelector("#invoice-orders");
    expect(orders).toBeInstanceOf(HTMLTextAreaElement);
    act(() => {
      const input = orders as HTMLTextAreaElement;
      Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")?.set?.call(input, "01435");
      input.dispatchEvent(new Event("input", { bubbles: true }));
    });
    const button = [...host.querySelectorAll("button")].find((node) => node.textContent === "Retrieve orders");
    expect(button).toBeTruthy();
    await act(async () => {
      button!.click();
      await new Promise((resolve) => setTimeout(resolve, 0));
    });
    expect(host.textContent).toContain(LOOKUP_NETWORK_ERROR);
    expect(host.textContent).not.toContain("Failed to fetch");
  });
});
