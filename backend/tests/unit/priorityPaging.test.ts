import { describe, expect, it } from "vitest";
import { RuleBasedScorer } from "../../src/domain/priority";
import type { Order } from "../../src/domain/types";
import { planPriorityPage, rankOpen } from "../../src/services/priorityPaging";

const TODAY = "2026-12-16";
const scorer = new RuleBasedScorer();

function order(id: number, dueDate: string, quantity: number, status: Order["status"] = "Pending"): Order {
  return {
    id,
    product: `P${id}`,
    quantity,
    status,
    dueDate,
    createdAt: "2026-12-01T00:00:00.000Z",
    updatedAt: "2026-12-01T00:00:00.000Z",
    createdBy: "t",
  };
}

const scoreOf = (o: Order) => scorer.score(o, TODAY)?.score ?? 0;

// 25 open orders with a spread of scores (and some ties), 4 completed.
const OPEN: Order[] = Array.from({ length: 25 }, (_, i) =>
  order(2000 + i, `2026-12-${String(10 + (i % 15)).padStart(2, "0")}`, 10 + ((i * 37) % 900)),
);
const COMPLETED: Order[] = [3001, 3002, 3003, 3004].map((id, i) =>
  order(id, `2026-12-0${i + 1}`, 100, "Completed"),
);
const RANKED = rankOpen(OPEN, scoreOf);

/** Stands in for the repository: Completed rows by due date then id, optionally reversed. */
function fetchCompleted(c: { offset: number; limit: number; reverse: boolean }): Order[] {
  const sorted = [...COMPLETED].sort((a, b) => a.dueDate.localeCompare(b.dueDate) || a.id - b.id);
  if (c.reverse) sorted.reverse();
  return sorted.slice(c.offset, c.offset + c.limit);
}

function page(n: number, size: number, reverse: boolean): Order[] {
  const plan = planPriorityPage(RANKED, COMPLETED.length, { reverse, page: n, pageSize: size });
  const done = plan.completed.limit > 0 ? fetchCompleted(plan.completed) : [];
  return plan.completedFirst ? [...done, ...plan.open] : [...plan.open, ...done];
}

describe("rankOpen", () => {
  it("sorts by score descending, then earlier due date, then lower id", () => {
    const a = order(5, "2026-12-20", 100);
    const b = order(3, "2026-12-20", 100);
    const c = order(9, "2026-12-18", 100);
    const flat = () => 50;
    expect(rankOpen([a, b, c], flat).map((o) => o.id)).toEqual([9, 3, 5]);
    const byQuantity = (o: Order) => o.quantity;
    expect(rankOpen([order(1, "2026-12-20", 10), order(2, "2026-12-20", 90)], byQuantity).map((o) => o.id)).toEqual([2, 1]);
  });

  it("does not mutate its input", () => {
    const input = [order(2, "2026-12-20", 10), order(1, "2026-12-19", 10)];
    rankOpen(input, scoreOf);
    expect(input.map((o) => o.id)).toEqual([2, 1]);
  });
});

describe("planPriorityPage across the open/completed boundary", () => {
  const FULL = [...RANKED, ...[...COMPLETED].sort((a, b) => a.dueDate.localeCompare(b.dueDate) || a.id - b.id)];
  const ids = (xs: Order[]) => xs.map((o) => o.id);

  for (const size of [10, 7]) {
    for (const reverse of [false, true]) {
      it(`pages of ${size}, reverse=${reverse}, concatenate to the whole sequence`, () => {
        const expected = reverse ? [...FULL].reverse() : FULL;
        const pages = Math.ceil(FULL.length / size);
        const got: Order[] = [];
        for (let p = 1; p <= pages; p++) {
          const items = page(p, size, reverse);
          expect(items.length).toBe(Math.min(size, FULL.length - (p - 1) * size));
          got.push(...items);
        }
        expect(ids(got)).toEqual(ids(expected));
        expect(page(pages + 1, size, reverse)).toEqual([]);
      });
    }
  }

  it("a page straddling the boundary has open rows then completed rows (default)", () => {
    // size 10, page 3 = rows 21..30: open 21..25 then 4 completed (29 rows total).
    expect(ids(page(3, 10, false))).toEqual([...ids(RANKED.slice(20)), 3001, 3002, 3003, 3004]);
  });

  it("a page straddling the boundary has completed rows then open rows (reverse)", () => {
    // reverse: completed 3004..3001 first, then lowest priority open first.
    expect(ids(page(1, 10, true))).toEqual([3004, 3003, 3002, 3001, ...ids([...RANKED].reverse().slice(0, 6))]);
  });

  it("only asks the repository for the completed rows the page needs", () => {
    expect(planPriorityPage(RANKED, 4, { reverse: false, page: 1, pageSize: 10 }).completed.limit).toBe(0);
    expect(planPriorityPage(RANKED, 4, { reverse: false, page: 3, pageSize: 10 }).completed).toEqual({
      offset: 0,
      limit: 4,
      reverse: false,
    });
    // 7 per page: page 3 is rows 15..21 (all open); page 4 is rows 22..28, 3 of them Completed.
    expect(planPriorityPage(RANKED, 4, { reverse: false, page: 3, pageSize: 7 }).completed.limit).toBe(0);
    expect(planPriorityPage(RANKED, 4, { reverse: false, page: 4, pageSize: 7 }).completed).toEqual({
      offset: 0,
      limit: 3,
      reverse: false,
    });
  });

  it("works with no completed orders and with no open orders", () => {
    const none = planPriorityPage(RANKED, 0, { reverse: true, page: 1, pageSize: 5 });
    expect(none.completed.limit).toBe(0);
    expect(ids(none.open)).toEqual(ids([...RANKED].reverse().slice(0, 5)));
    const onlyCompleted = planPriorityPage([], 4, { reverse: false, page: 1, pageSize: 3 });
    expect(onlyCompleted.open).toEqual([]);
    expect(onlyCompleted.completed).toEqual({ offset: 0, limit: 3, reverse: false });
    const second = planPriorityPage([], 4, { reverse: false, page: 2, pageSize: 3 });
    expect(second.completed).toEqual({ offset: 3, limit: 1, reverse: false });
  });
});
