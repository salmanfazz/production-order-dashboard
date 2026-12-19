import { describe, it, expect } from "vitest";
import { RuleBasedScorer, levelFor, reasonFor } from "../../src/domain/priority";
import type { Status } from "../../src/domain/types";

const TODAY = "2026-12-16";
const scorer = new RuleBasedScorer();

function score(quantity: number, dueDate: string, status: Status = "Pending") {
  return scorer.score({ status, quantity, dueDate }, TODAY);
}

describe("RuleBasedScorer", () => {
  const rows: Array<[number, string, number, number, number, string]> = [
    [250, "2026-12-22", 46, 15, 61, "Medium"],
    [500, "2026-12-17", 74, 16, 90, "High"],
    [1200, "2026-12-30", 0, 19, 19, "Low"],
    [20, "2026-12-14", 80, 8, 88, "High"],
    [60, "2026-12-18", 69, 11, 80, "High"],
  ];

  it.each(rows)("qty %i due %s gives %i + %i = %i (%s)", (qty, due, dueP, qtyP, total, level) => {
    const r = score(qty, due);
    expect(r).not.toBeNull();
    expect(r!.breakdown).toEqual({ dueDate: dueP, quantity: qtyP });
    expect(r!.score).toBe(total);
    expect(r!.level).toBe(level);
  });

  it("scores 1 unit due today as 80 High (all the due-date points, none for quantity)", () => {
    const r = score(1, "2026-12-16")!;
    expect(r.breakdown).toEqual({ dueDate: 80, quantity: 0 });
    expect(r.score).toBe(80);
    expect(r.level).toBe("High");
  });

  it("starts an overdue order at 80 whatever its quantity", () => {
    const r = score(1, "2026-12-01")!;
    expect(r.breakdown.dueDate).toBe(80);
    expect(r.score).toBeGreaterThanOrEqual(80);
    expect(r.overdue).toBe(true);
    expect(r.reason).toBe("Overdue by 15 days, 1 unit.");
  });

  it("scores 1 unit due far out as 0 Low", () => {
    const r = score(1, "2027-02-01")!;
    expect(r.score).toBe(0);
    expect(r.level).toBe("Low");
  });

  it("scores 2000 units due at the horizon as 20 Low (the quantity points alone)", () => {
    const r = score(2000, "2026-12-30")!;
    expect(r.breakdown).toEqual({ dueDate: 0, quantity: 20 });
    expect(r.score).toBe(20);
    expect(r.level).toBe("Low");
  });

  it("caps a huge quantity overdue at 100 High (80 due-date + 20 quantity)", () => {
    const r = score(1_000_000, "2026-12-01")!;
    expect(r.breakdown).toEqual({ dueDate: 80, quantity: 20 });
    expect(r.score).toBe(100);
    expect(r.level).toBe("High");
  });

  it("returns null for a Completed order", () => {
    expect(score(500, "2026-12-17", "Completed")).toBeNull();
  });

  it("flags overdue only when daysUntilDue is below zero", () => {
    const late = score(10, "2026-12-15")!;
    expect(late.daysUntilDue).toBe(-1);
    expect(late.overdue).toBe(true);
    const today = score(10, "2026-12-16")!;
    expect(today.daysUntilDue).toBe(0);
    expect(today.overdue).toBe(false);
    const soon = score(10, "2026-12-17")!;
    expect(soon.overdue).toBe(false);
  });

  it("includes the reason template", () => {
    expect(score(500, "2026-12-17")!.reason).toBe("Due tomorrow, 500 units.");
  });
});

describe("levelFor", () => {
  it("maps score boundaries to levels", () => {
    expect(levelFor(39)).toBe("Low");
    expect(levelFor(40)).toBe("Medium");
    expect(levelFor(69)).toBe("Medium");
    expect(levelFor(70)).toBe("High");
  });
});

describe("reasonFor", () => {
  it("builds the template sentence", () => {
    expect(reasonFor(-2, 20)).toBe("Overdue by 2 days, 20 units.");
    expect(reasonFor(-1, 5)).toBe("Overdue by 1 day, 5 units.");
    expect(reasonFor(0, 60)).toBe("Due today, 60 units.");
    expect(reasonFor(1, 500)).toBe("Due tomorrow, 500 units.");
    expect(reasonFor(2, 1200)).toBe("Due in 2 days, 1,200 units.");
  });

  it("uses singular unit and still follows the template for far dates", () => {
    expect(reasonFor(-1, 1)).toBe("Overdue by 1 day, 1 unit.");
    expect(reasonFor(20, 1_000_000)).toBe("Due in 20 days, 1,000,000 units.");
  });
});
