export interface PageRange {
  /** Number of pages, never below 1 (an empty list is one empty page). */
  pages: number;
  /** 1-based position of the first order on the page, or 0 when there are none. */
  from: number;
  /** 1-based position of the last order on the page, or 0 when there are none. */
  to: number;
}

/** The "Showing from to to of total" arithmetic for a 1-based page. */
export function pageRange(page: number, pageSize: number, total: number): PageRange {
  const pages = Math.max(1, Math.ceil(total / pageSize));
  if (total <= 0) return { pages, from: 0, to: 0 };
  const from = (page - 1) * pageSize + 1;
  return { pages, from, to: Math.min(page * pageSize, total) };
}
