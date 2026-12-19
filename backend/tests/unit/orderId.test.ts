import { describe, expect, it } from "vitest";
import { formatOrderId, parseOrderId } from "../../src/http/orderId";

describe("parseOrderId", () => {
  it("accepts the exact ORD-<digits> form", () => {
    expect(parseOrderId("ORD-1001")).toBe(1001);
    expect(parseOrderId("ORD-1")).toBe(1);
    expect(parseOrderId("ORD-2147483647")).toBe(2147483647);
  });

  it.each([
    "",
    "abc",
    "ORD-",
    "1001",
    "ord-1001",
    "Ord-1001",
    "ORD1001",
    "ORD--1",
    "ORD-+1001",
    "ORD- 1001",
    "ORD-1001 ",
    " ORD-1001",
    "ORD-1001\n",
    "ORD-01001",
    "ORD-0",
    "ORD-1.5",
    "ORD-1e3",
    "ORD-0x10",
    "ORD-٣٣",
    "ORD-2147483648",
    "ORD-99999999999999999999",
  ])("rejects %j", (raw) => {
    expect(parseOrderId(raw)).toBeNull();
  });

  it("formats a key back to the API form", () => {
    expect(formatOrderId(1007)).toBe("ORD-1007");
    expect(parseOrderId(formatOrderId(1007))).toBe(1007);
  });
});
