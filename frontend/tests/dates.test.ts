import { describe, expect, it } from "vitest";
import { daysBetween, dueWord, formatDate, formatDateTime, formatDue, isPlausibleDate, isRealDate, utcToday } from "../src/lib/dates";

describe("formatDate", () => {
  it("writes the short weekday, day and month", () => {
    expect(formatDate("2026-12-16")).toBe("Wed 16 Dec");
    expect(formatDate("2026-12-22")).toBe("Tue 22 Dec");
    expect(formatDate("2027-01-01")).toBe("Fri 1 Jan");
  });

  it("can include the year", () => {
    expect(formatDate("2026-12-16", true)).toBe("Wed 16 Dec 2026");
  });

  it("returns the input unchanged when it is not a date", () => {
    expect(formatDate("soon")).toBe("soon");
    expect(formatDate("2026-13-40")).toBe("2026-13-40");
  });
});

describe("formatDue", () => {
  it("shows only the date when the order is not overdue", () => {
    expect(formatDue("2026-12-22", 6, false)).toBe("Tue 22 Dec");
    expect(formatDue("2026-12-16", 0, false)).toBe("Wed 16 Dec");
  });

  it("adds how many days late an overdue order is, from the API's day count", () => {
    expect(formatDue("2026-12-14", -2, true)).toBe("Mon 14 Dec (2 days late)");
    expect(formatDue("2026-12-15", -1, true)).toBe("Tue 15 Dec (1 day late)");
  });
});

describe("dueWord", () => {
  it("uses the wording of the mockup", () => {
    expect(dueWord(-2)).toBe("overdue by 2 days");
    expect(dueWord(-1)).toBe("overdue by 1 day");
    expect(dueWord(0)).toBe("due today");
    expect(dueWord(1)).toBe("due tomorrow");
    expect(dueWord(6)).toBe("due in 6 days");
  });
});

describe("date helpers", () => {
  it("recognises real calendar dates only", () => {
    expect(isRealDate("2026-12-16")).toBe(true);
    expect(isRealDate("2028-02-29")).toBe(true);
    expect(isRealDate("2026-02-29")).toBe(false);
    expect(isRealDate("2026-13-01")).toBe(false);
    expect(isRealDate("16/12/2026")).toBe(false);
    expect(isRealDate("")).toBe(false);
  });

  it("counts whole days between dates", () => {
    expect(daysBetween("2026-12-16", "2026-12-17")).toBe(1);
    expect(daysBetween("2026-12-16", "2026-12-16")).toBe(0);
    expect(daysBetween("2026-12-16", "2026-12-14")).toBe(-2);
    expect(daysBetween("2026-12-16", "2027-01-01")).toBe(16);
  });

  it("gives today's UTC date as YYYY-MM-DD", () => {
    expect(utcToday()).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });

  it("formats a history time in local time", () => {
    expect(formatDateTime("2026-12-14T07:55:00")).toBe("Mon 14 Dec, 07:55");
    expect(formatDateTime("not a date")).toBe("not a date");
  });
});

describe("isPlausibleDate", () => {
  it("accepts a real date with a year from 1900 to 2200", () => {
    expect(isPlausibleDate("2026-12-19")).toBe(true);
    expect(isPlausibleDate("1900-01-01")).toBe(true);
    expect(isPlausibleDate("2200-12-31")).toBe(true);
  });

  it("rejects the in-between years that appear while a year is being typed", () => {
    for (const typed of ["0002-12-19", "0020-12-19", "0202-12-19", "1899-12-19", "2201-01-01"]) {
      expect(isPlausibleDate(typed)).toBe(false);
    }
    expect(isRealDate("0202-12-19")).toBe(true); // a "real" date, yet not one to filter by
    expect(isRealDate("0002-12-19")).toBe(false); // Date.UTC reads year 2 as 1902, which is why a half-typed year used to clear the range
  });

  it("rejects anything that is not a real calendar date", () => {
    expect(isPlausibleDate("")).toBe(false);
    expect(isPlausibleDate("2026-02-30")).toBe(false);
    expect(isPlausibleDate("2026-12")).toBe(false);
  });
});
