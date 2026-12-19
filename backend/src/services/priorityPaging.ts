import type { Order } from "../domain/types";

/** Open orders by score (highest first), then the sooner due date, then the lower id. Does not mutate `open`. */
export function rankOpen(open: readonly Order[], scoreOf: (o: Order) => number): Order[] {
  return open
    .map((order) => ({ order, score: scoreOf(order) }))
    .sort(
      (a, b) =>
        b.score - a.score ||
        a.order.dueDate.localeCompare(b.order.dueDate) ||
        a.order.id - b.order.id,
    )
    .map((x) => x.order);
}

export interface CompletedRange {
  offset: number;
  limit: number;
  /** Passed to `listCompleted`: false is due date soonest first. */
  reverse: boolean;
}

export interface PriorityPagePlan {
  /** The open orders on this page, already in display order. */
  open: Order[];
  /** The slice of Completed orders to read from the repository. `limit` 0 means read nothing. */
  completed: CompletedRange;
  /** True when the Completed rows come before the open rows on the page (reverse direction). */
  completedFirst: boolean;
}

/**
 * Pages the sequence "all open orders by priority, then all Completed orders by due date"
 * (or that whole sequence reversed) without ever loading the Completed orders: it returns
 * the open rows for the page and the exact Completed range to read.
 *
 * `rankedOpen` is the full open list from `rankOpen`; `completedTotal` is how many Completed
 * orders the filter allows (0 when the filter excludes them).
 */
export function planPriorityPage(
  rankedOpen: readonly Order[],
  completedTotal: number,
  p: { reverse: boolean; page: number; pageSize: number },
): PriorityPagePlan {
  const start = (p.page - 1) * p.pageSize;
  const end = start + p.pageSize;
  const openTotal = rankedOpen.length;

  if (!p.reverse) {
    // Sequence: open 0..N-1, then completed 0..M-1.
    const cStart = Math.max(start - openTotal, 0);
    const cEnd = Math.min(Math.max(end - openTotal, 0), completedTotal);
    return {
      open: rankedOpen.slice(start, Math.min(end, openTotal)),
      completed: { offset: cStart, limit: Math.max(cEnd - cStart, 0), reverse: false },
      completedFirst: false,
    };
  }

  // Sequence: completed M-1..0 (the repository's reverse order), then open N-1..0.
  const cStart = Math.min(start, completedTotal);
  const cEnd = Math.min(end, completedTotal);
  const oStart = Math.min(Math.max(start - completedTotal, 0), openTotal);
  const oEnd = Math.min(Math.max(end - completedTotal, 0), openTotal);
  return {
    // Reversed open index k is rankedOpen[N-1-k], so [oStart, oEnd) maps to [N-oEnd, N-oStart) reversed.
    open: rankedOpen.slice(openTotal - oEnd, openTotal - oStart).reverse(),
    completed: { offset: cStart, limit: cEnd - cStart, reverse: true },
    completedFirst: true,
  };
}
