export type Panel = "error" | "loading" | "empty" | "noMatch" | "table";

export interface ScreenInput {
  /** A load error is set. */
  error: boolean;
  /** Rows currently loaded for this page. */
  itemCount: number;
  /** Rows matching the current filter and search, over all pages. */
  total: number;
  loading: boolean;
  /** Orders in the whole database, ignoring filter and search. */
  countAll: number;
  /** A status filter or a search text is active. */
  filtered: boolean;
}

export interface ScreenState {
  /** What fills the table area. */
  panel: Panel;
  /** The table is showing but the last refresh failed: show a one-line error above it. */
  inlineError: boolean;
  /** The filter, search and sort controls. Hidden only when there are no orders at all. */
  toolbar: boolean;
  /** The "Showing x to y" bar. */
  pagination: boolean;
}

/**
 * Decides what the orders area shows. With rows on screen the table always wins, so a refetch never
 * flashes a skeleton and a failed refresh keeps the rows. With no rows the order is
 * error, loading, no orders at all, then no match.
 */
export function screenState(input: ScreenInput): ScreenState {
  const { error, itemCount, total, loading, countAll, filtered } = input;
  const toolbar = filtered || loading || error || countAll > 0;

  if (itemCount > 0) {
    return { panel: "table", inlineError: error, toolbar, pagination: total > 0 };
  }

  let panel: Panel;
  if (error) panel = "error";
  else if (loading) panel = "loading";
  // The total says rows exist but none are loaded yet (a race): wait for them, never "Showing 0 to 0".
  else if (total > 0) panel = "loading";
  else if (filtered) panel = "noMatch";
  else if (countAll === 0) panel = "empty";
  else panel = "noMatch";
  return { panel, inlineError: false, toolbar, pagination: false };
}
