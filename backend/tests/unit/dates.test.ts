import { describe, it, expect } from "vitest";
import { daysBetween, isRealDate, todayUtc } from "../../src/domain/dates";

describe("daysBetween", () => {
  it("counts forward and backward whole days", () => {
    expect(daysBetween("2026-12-16", "2026-12-17")).toBe(1);
    expect(daysBetween("2026-12-16", "2026-12-14")).toBe(-2);
    expect(daysBetween("2026-12-16", "2026-12-16")).toBe(0);
  });

  it("is not affected by daylight saving changes", () => {
    expect(daysBetween("2026-03-07", "2026-03-09")).toBe(2);
    expect(daysBetween("2026-10-30", "2026-11-02")).toBe(3);
  });

  it("handles leap years", () => {
    expect(daysBetween("2028-02-28", "2028-03-01")).toBe(2);
    expect(daysBetween("2027-02-28", "2027-03-01")).toBe(1);
  });
});

describe("isRealDate", () => {
  it("accepts real calendar dates", () => {
    expect(isRealDate("2026-12-17")).toBe(true);
    expect(isRealDate("2028-02-29")).toBe(true);
  });

  it("rejects impossible or wrongly formatted dates", () => {
    expect(isRealDate("2026-02-30")).toBe(false);
    expect(isRealDate("2027-02-29")).toBe(false);
    expect(isRealDate("12/20/2026")).toBe(false);
    expect(isRealDate("2026-1-5")).toBe(false);
    expect(isRealDate("2026-13-01")).toBe(false);
    expect(isRealDate("")).toBe(false);
    expect(isRealDate("2026-12-17T00:00:00Z")).toBe(false);
  });
});

describe("todayUtc", () => {
  it("returns the UTC calendar date", () => {
    expect(todayUtc(new Date("2026-12-17T00:00:00Z"))).toBe("2026-12-17");
    expect(todayUtc(new Date("2026-12-17T23:59:59Z"))).toBe("2026-12-17");
    expect(todayUtc(new Date("2026-12-17T23:30:00-05:00"))).toBe("2026-12-18");
  });
});
