export type SortKey = "priority" | "due" | "id" | "product" | "quantity" | "status";

export interface SortInfo {
  label: string;
  /** What the first click gives, and what the second (reversed) click gives. */
  first: string;
  second: string;
  /** The arrow for each of those: up when the values run low to high, down when they run high to low. */
  arrows: [string, string];
}

export const SORTS: Record<SortKey, SortInfo> = {
  id: { label: "Order ID", first: "lowest first", second: "highest first", arrows: ["↑", "↓"] },
  product: { label: "Product", first: "A to Z", second: "Z to A", arrows: ["↑", "↓"] },
  quantity: { label: "Quantity", first: "largest first", second: "smallest first", arrows: ["↓", "↑"] },
  status: { label: "Status", first: "Pending first", second: "Completed first", arrows: ["↑", "↓"] },
  due: { label: "Due date", first: "soonest first", second: "latest first", arrows: ["↑", "↓"] },
  priority: { label: "Priority", first: "highest first", second: "lowest first", arrows: ["↓", "↑"] },
};

/** The accessible name of a column's sort button. */
export function sortAria(key: SortKey, active: boolean, reverse: boolean): string {
  const s = SORTS[key];
  const dir = active && reverse ? s.second : s.first;
  return `Sort by ${s.label}, ${dir}${active ? ". Select again to reverse." : ""}`;
}

/** The `aria-sort` value of a column header. */
export function ariaSortOf(key: SortKey, active: boolean, reverse: boolean): "ascending" | "descending" | "none" {
  if (!active) return "none";
  return SORTS[key].arrows[reverse ? 1 : 0] === "↑" ? "ascending" : "descending";
}
