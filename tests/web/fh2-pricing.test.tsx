import fs from "node:fs";
import path from "node:path";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { SubscribeButton } from "@/components/billing/subscribe-button";

const root = path.resolve(__dirname, "../..");

describe("FH2 pricing / checkout start", () => {
  const assign = vi.fn();

  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
    assign.mockReset();
  });

  beforeEach(() => {
    assign.mockReset();
    Object.defineProperty(window, "location", {
      configurable: true,
      value: { assign, href: "http://localhost:3000/pricing" },
    });
  });

  it("FH2-T1 (FT-14 UI) the request body sends only planId", async () => {
    const planId = "11111111-1111-4111-8111-111111111111";
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({ url: "https://checkout.stripe.com/c/pay/cs_test_x" }),
    });
    vi.stubGlobal("fetch", fetchMock);

    render(<SubscribeButton planId={planId} />);
    fireEvent.click(screen.getByRole("button", { name: "Subscribe" }));

    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));
    const [, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(JSON.parse(String(init.body))).toEqual({ planId });
    expect(Object.keys(JSON.parse(String(init.body)))).toEqual(["planId"]);
    await waitFor(() =>
      expect(assign).toHaveBeenCalledWith("https://checkout.stripe.com/c/pay/cs_test_x"),
    );
  });

  it("FH2-T2 double click creates one request (button disabled)", async () => {
    const planId = "22222222-2222-4222-8222-222222222222";
    let resolveFetch: ((value: unknown) => void) | undefined;
    const fetchMock = vi.fn().mockImplementation(
      () =>
        new Promise((resolve) => {
          resolveFetch = resolve;
        }),
    );
    vi.stubGlobal("fetch", fetchMock);

    render(<SubscribeButton planId={planId} />);
    const button = screen.getByRole("button", { name: "Subscribe" });
    fireEvent.click(button);
    fireEvent.click(button);
    fireEvent.click(button);

    await waitFor(() => expect(button).toBeDisabled());
    expect(fetchMock).toHaveBeenCalledTimes(1);

    resolveFetch?.({
      ok: true,
      status: 200,
      json: async () => ({ url: "https://checkout.stripe.com/c/pay/cs_test_y" }),
    });
    await waitFor(() =>
      expect(assign).toHaveBeenCalledWith("https://checkout.stripe.com/c/pay/cs_test_y"),
    );
  });

  it("FH2-T5 no card/CVC/expiry input exists anywhere in src (source scan)", () => {
    const srcRoot = path.join(root, "src");
    const hits: string[] = [];

    function walk(dir: string) {
      for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) {
          walk(full);
          continue;
        }
        if (!/\.(tsx|jsx|html)$/.test(entry.name)) continue;
        const text = fs.readFileSync(full, "utf8");
        const patterns = [
          /name=["']card[_-]?number["']/i,
          /name=["']cvc["']/i,
          /name=["']cvv["']/i,
          /name=["']expiry["']/i,
          /name=["']exp[_-]?month["']/i,
          /name=["']exp[_-]?year["']/i,
          /autocomplete=["']cc-(number|csc|exp)/i,
          /data-field=["'](pan|cvc|expiry)["']/i,
        ];
        for (const re of patterns) {
          if (re.test(text)) hits.push(`${path.relative(root, full)} ~ ${re}`);
        }
      }
    }

    walk(srcRoot);
    expect(hits).toEqual([]);
  });
});
