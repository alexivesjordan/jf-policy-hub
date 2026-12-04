// @vitest-environment happy-dom
import { act } from "react";
import { createElement, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { TwoStepWizard, TwoStepWizardScreen, type WizardActions } from "@/components/two-step-wizard";
import { SETUP_SESSION_KEY } from "@/lib/two-step-wizard";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh: () => undefined, push: () => undefined, replace: () => undefined }),
}));

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

function mount(node: ReactNode) {
  const host = document.createElement("div");
  document.body.appendChild(host);
  const root: Root = createRoot(host);
  act(() => {
    root.render(node);
  });
  return {
    host,
    unmount() {
      act(() => root.unmount());
      host.remove();
    },
  };
}

const actions: WizardActions = {
  async enroll() {
    return { factorId: "factor-1", qr: "data:image/svg+xml,abc", secret: "SECRETKEY" };
  },
  async verifyTotp() {
    return { ok: false, error: "wrong" };
  },
};

describe("two-step wizard", () => {
  beforeEach(() => {
    sessionStorage.clear();
    localStorage.clear();
  });
  it("walks the introduction and has no way to skip", () => {
    const view = mount(createElement(TwoStepWizard, { required: true, actions, start: blankStart() }));
    const dialog = view.host.querySelector("[role='dialog']");
    expect(dialog?.getAttribute("aria-modal")).toBe("true");
    expect(dialog?.getAttribute("data-step")).toBe("intro");
    expect(view.host.textContent).toContain("Step 1 of 5");
    expect(view.host.textContent).toContain("Protect your Jordan Pulse account");
    expect(view.host.textContent).not.toContain("Recovery");
    expect(view.host.textContent).toContain("Sign out");
    expect(view.host.textContent).toContain("Ask Alex");
    expect(view.host.textContent).not.toContain("Skip");
    expect(view.host.textContent).not.toContain("Later");
    expect(view.host.textContent).not.toContain("Close");
    expect(view.host.querySelector("form[action='/auth/sign-out']")).toBeTruthy();

    const button = [...view.host.querySelectorAll("button")].find((item) => item.textContent === "Continue");
    act(() => {
      button?.dispatchEvent(new MouseEvent("click", { bubbles: true }));
    });
    expect(view.host.textContent).toContain("Get an authenticator app");
    expect(view.host.textContent).toContain("Google Authenticator");
    view.unmount();
  });

  it("does not dismiss when Escape is pressed", () => {
    let closed = 0;
    const view = mount(
      createElement(TwoStepWizard, {
        required: true,
        actions,
        start: blankStart(),
        onClose: () => {
          closed += 1;
        },
      }),
    );
    const dialog = view.host.querySelector("[role='dialog']");
    act(() => {
      dialog?.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    });
    expect(closed).toBe(0);
    expect(view.host.querySelector("[role='dialog']")).toBeTruthy();
    view.unmount();
  });

  it("opens at the intro for a due user with a pending factor", async () => {
    let enrolled = 0;
    const view = mount(
      createElement(TwoStepWizard, {
        required: true,
        actions: {
          ...actions,
          async enroll() {
            enrolled += 1;
            return { factorId: "stale-factor", qr: "data:image/svg+xml,abc", secret: "SECRETKEY" };
          },
        },
        start: { ...blankStart(), unverifiedFactorId: "stale-factor" },
      }),
    );
    expect(view.host.querySelector("[data-step='intro']")).toBeTruthy();
    expect(view.host.textContent).toContain("Step 1 of 5");
    expect(view.host.textContent).not.toContain("Scan this code");
    await act(async () => {
      await Promise.resolve();
    });
    expect(enrolled).toBe(0);
    expect(localStorage.getItem(SETUP_SESSION_KEY)).toBeNull();
    view.unmount();
  });

  it("opens at the QR step when this browser session already passed the intro", async () => {
    const view = mount(
      createElement(TwoStepWizard, {
        required: true,
        actions,
        start: { ...blankStart(), unverifiedFactorId: "stale-factor", passedIntro: true },
      }),
    );
    expect(view.host.querySelector("[data-step='scan']")).toBeTruthy();
    expect(view.host.textContent).toContain("Step 3 of 5");
    await act(async () => {
      await Promise.resolve();
    });
    expect(view.host.querySelector("img")?.getAttribute("alt")).toBe("Authenticator setup code");
    view.unmount();
  });

  it("opens at the intro for a due user with no factor", () => {
    const view = mount(createElement(TwoStepWizard, { required: true, actions, start: blankStart() }));
    expect(view.host.querySelector("[data-step='intro']")).toBeTruthy();
    expect(view.host.textContent).toContain("Step 1 of 5");
    view.unmount();
  });

  it("returns to the QR step after a refresh in the same tab", async () => {
    const first = mount(createElement(TwoStepWizard, { required: true, actions, start: blankStart() }));
    const continueFrom = (host: HTMLElement) => {
      const button = [...host.querySelectorAll("button")].find((item) => item.textContent === "Continue");
      act(() => {
        button?.dispatchEvent(new MouseEvent("click", { bubbles: true }));
      });
    };
    continueFrom(first.host);
    expect(first.host.querySelector("[data-step='app']")).toBeTruthy();
    continueFrom(first.host);
    expect(first.host.querySelector("[data-step='scan']")).toBeTruthy();
    await act(async () => {
      await Promise.resolve();
    });
    expect(first.host.querySelector("img")?.getAttribute("alt")).toBe("Authenticator setup code");
    expect(sessionStorage.getItem(SETUP_SESSION_KEY)).toContain("factor-1");
    first.unmount();

    const second = mount(
      createElement(TwoStepWizard, {
        required: true,
        actions: {
          ...actions,
          async enroll() {
            throw new Error("should reuse the saved setup key");
          },
        },
        start: { ...blankStart(), unverifiedFactorId: "factor-1" },
      }),
    );
    expect(second.host.querySelector("[data-step='scan']")).toBeTruthy();
    expect(second.host.textContent).toContain("Step 3 of 5");
    expect(second.host.querySelector("img")?.getAttribute("src")).toBe("data:image/svg+xml,abc");
    second.unmount();
  });

  it("stays on the code step when the code is rejected", async () => {
    const view = mount(
      createElement(TwoStepWizard, {
        required: true,
        actions,
        start: { ...blankStart(), verifiedFactorId: "factor-live" },
      }),
    );
    expect(view.host.querySelector("[data-step='code']")).toBeTruthy();
    const input = view.host.querySelector("input[autocomplete='one-time-code']") as HTMLInputElement;
    const form = view.host.querySelector("form");
    await act(async () => {
      const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set;
      setter?.call(input, "123456");
      input.dispatchEvent(new Event("input", { bubbles: true }));
      form?.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true }));
      await Promise.resolve();
    });
    expect(view.host.querySelector("[data-step='code']")).toBeTruthy();
    expect(view.host.textContent).toContain("That code was not accepted.");
    expect(view.host.textContent).not.toContain("Recovery");
    view.unmount();
  });

  it("finishes on the success step after the code is accepted", async () => {
    const view = mount(
      createElement(TwoStepWizard, {
        required: true,
        actions: {
          ...actions,
          async verifyTotp() {
            return { ok: true };
          },
        },
        start: { ...blankStart(), verifiedFactorId: "factor-live" },
      }),
    );
    const input = view.host.querySelector("input[autocomplete='one-time-code']") as HTMLInputElement;
    const form = view.host.querySelector("form");
    await act(async () => {
      const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set;
      setter?.call(input, "123456");
      input.dispatchEvent(new Event("input", { bubbles: true }));
      form?.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true }));
      await Promise.resolve();
    });
    expect(view.host.querySelector("[data-step='done']")).toBeTruthy();
    expect(view.host.textContent).toContain("Two-step is on");
    expect(view.host.textContent).toContain("Step 5 of 5");
    expect(view.host.textContent).not.toContain("Recovery");
    view.unmount();
  });

  it("shows the code error and sign out in the screen", () => {
    const view = mount(
      createElement(TwoStepWizardScreen, {
        step: "code",
        required: true,
        qr: "",
        secret: "",
        secretVisible: false,
        code: "",
        error: "Check your connection and try again.",
        locked: false,
        remember: false,
        busy: false,
      }),
    );
    expect(view.host.textContent).toContain("Enter the code");
    expect(view.host.textContent).toContain("Check your connection and try again.");
    expect(view.host.querySelector("input")?.getAttribute("inputmode")).toBe("numeric");
    expect(view.host.textContent).not.toContain("Close");
    expect(view.host.textContent).not.toContain("Recovery");
    view.unmount();
  });
});

function blankStart() {
  return {
    verifiedFactorId: null,
    unverifiedFactorId: null,
    sessionAssured: false,
  };
}
