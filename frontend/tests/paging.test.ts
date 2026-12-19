import { describe, expect, it } from "vitest";
import { pageRange } from "../src/lib/paging";

describe("pageRange", () => {
  it("is one empty page for no orders", () => {
    expect(pageRange(1, 20, 0)).toEqual({ pages: 1, from: 0, to: 0 });
  });

  it("covers a single order", () => {
    expect(pageRange(1, 20, 1)).toEqual({ pages: 1, from: 1, to: 1 });
  });

  it("fills exactly one page at 20", () => {
    expect(pageRange(1, 20, 20)).toEqual({ pages: 1, from: 1, to: 20 });
  });

  it("spills one order onto a second page at 21", () => {
    expect(pageRange(1, 20, 21)).toEqual({ pages: 2, from: 1, to: 20 });
    expect(pageRange(2, 20, 21)).toEqual({ pages: 2, from: 21, to: 21 });
  });

  it("ends the last of 134 orders on page 7 with 121 to 134", () => {
    expect(pageRange(1, 20, 134)).toEqual({ pages: 7, from: 1, to: 20 });
    expect(pageRange(7, 20, 134)).toEqual({ pages: 7, from: 121, to: 134 });
  });
});
