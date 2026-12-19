import { describe, expect, it } from "vitest";
import { canTransition } from "../../src/domain/status";
import { STATUSES, type Status } from "../../src/domain/types";

const table: Array<[Status, Status, boolean]> = [
  ["Pending", "Pending", false],
  ["Pending", "In Progress", true],
  ["Pending", "Completed", false],
  ["In Progress", "Pending", true],
  ["In Progress", "In Progress", false],
  ["In Progress", "Completed", true],
  ["Completed", "Pending", false],
  ["Completed", "In Progress", false],
  ["Completed", "Completed", false],
];

describe("canTransition", () => {
  it.each(table)("%s -> %s is %s", (from, to, expected) => {
    expect(canTransition(from, to)).toBe(expected);
  });

  it("covers every pair of statuses", () => {
    expect(table).toHaveLength(STATUSES.length * STATUSES.length);
  });
});
