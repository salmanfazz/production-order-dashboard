import { afterEach, describe, expect, it, vi } from "vitest";
import { newRequestId } from "../src/api/requestId";

const V4 = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("newRequestId", () => {
  it("returns a lowercase v4 UUID and a different one each time", () => {
    const a = newRequestId();
    expect(a).toMatch(V4);
    expect(newRequestId()).not.toBe(a);
  });

  it("builds a v4 UUID from getRandomValues when randomUUID is missing (plain-http page)", () => {
    vi.stubGlobal("crypto", {
      getRandomValues: (bytes: Uint8Array) => {
        bytes.fill(0xff);
        return bytes;
      },
    });
    const id = newRequestId();
    expect(id).toMatch(V4);
    expect(id).toBe("ffffffff-ffff-4fff-bfff-ffffffffffff");
  });

  it("still returns a v4 UUID when there is no crypto at all", () => {
    vi.stubGlobal("crypto", undefined);
    expect(newRequestId()).toMatch(V4);
  });
});
