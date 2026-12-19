import { describe, expect, it } from "vitest";
import { previewPriority, reasonFor } from "../src/lib/priorityPreview";

const TODAY = "2026-12-16";

describe("previewPriority", () => {
  it.each([
    [250, "2026-12-22", 61],
    [500, "2026-12-17", 90],
    [1200, "2026-12-30", 19],
    [20, "2026-12-14", 88],
    [60, "2026-12-18", 80],
  ])("gives the seed row (%i units, due %s) a score of %i", (quantity, due, score) => {
    expect(previewPriority(quantity, due, TODAY)?.score).toBe(score);
  });

  it("sets the level from the thresholds", () => {
    expect(previewPriority(500, "2026-12-17", TODAY)?.level).toBe("High");
    expect(previewPriority(250, "2026-12-22", TODAY)?.level).toBe("Medium");
    expect(previewPriority(1200, "2026-12-30", TODAY)?.level).toBe("Low");
  });

  it("scores 1 unit due today as 80, High", () => {
    expect(previewPriority(1, TODAY, TODAY)).toMatchObject({ score: 80, level: "High" });
  });

  it("scores 2000 units due 14 days out as 20, Low", () => {
    expect(previewPriority(2000, "2026-12-30", TODAY)).toMatchObject({ score: 20, level: "Low" });
  });

  it("scores the most urgent and largest order as 100", () => {
    expect(previewPriority(2000, "2026-12-01", TODAY)).toMatchObject({ score: 100, level: "High" });
  });

  it("gives overdue orders the full due-date points", () => {
    expect(previewPriority(20, "2026-12-14", TODAY)?.reason).toBe("Overdue by 2 days, 20 units.");
  });

  it("accepts 1,000,000 units and rejects 1,000,001", () => {
    expect(previewPriority(1_000_000, TODAY, TODAY)).not.toBeNull();
    expect(previewPriority(1_000_001, TODAY, TODAY)).toBeNull();
  });

  it.each([
    [0, "2026-12-17"],
    [-5, "2026-12-17"],
    [1.5, "2026-12-17"],
    [Number.NaN, "2026-12-17"],
    [10, ""],
    [10, "2026-02-30"],
    [10, "17/12/2026"],
  ])("returns null for %s units due %s", (quantity, due) => {
    expect(previewPriority(quantity, due, TODAY)).toBeNull();
  });

  it("returns null when today is not a real date", () => {
    expect(previewPriority(10, "2026-12-17", "nope")).toBeNull();
  });

  it("writes the reason the way the server does", () => {
    expect(previewPriority(500, "2026-12-17", TODAY)?.reason).toBe("Due tomorrow, 500 units.");
    expect(previewPriority(1, TODAY, TODAY)?.reason).toBe("Due today, 1 unit.");
    expect(previewPriority(1200, "2026-12-30", TODAY)?.reason).toBe("Due in 14 days, 1,200 units.");
    expect(reasonFor(-1, 1)).toBe("Overdue by 1 day, 1 unit.");
    expect(reasonFor(5, 1_000_000)).toBe("Due in 5 days, 1,000,000 units.");
  });
});
