import { afterEach, describe, expect, it, vi } from "vitest";
import { scrollBehavior } from "../src/lib/motion";

function stubMedia(reduce: boolean) {
  vi.stubGlobal(
    "matchMedia",
    vi.fn((query: string) => ({ matches: reduce && query === "(prefers-reduced-motion: reduce)", media: query })),
  );
}

afterEach(() => vi.unstubAllGlobals());

describe("scrollBehavior", () => {
  it("is auto when the user prefers reduced motion", () => {
    stubMedia(true);
    expect(scrollBehavior()).toBe("auto");
  });

  it("is smooth otherwise", () => {
    stubMedia(false);
    expect(scrollBehavior()).toBe("smooth");
  });

  it("is smooth when matchMedia does not exist", () => {
    vi.stubGlobal("matchMedia", undefined);
    expect(scrollBehavior()).toBe("smooth");
  });
});
