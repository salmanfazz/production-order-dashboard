import type { Level } from "../api/types";
import { daysBetween, isRealDate } from "./dates";

/**
 * The priority formula, used only for the live preview in the New order dialog. It is a deliberate
 * duplicate of the backend's (backend/src/config.ts `SCORE`, backend/src/domain/priority.ts), so the
 * preview can answer without a request. The server stays the authority: it scores the created order.
 */
export const PRIORITY = {
  dueWeight: 80,
  quantityWeight: 20,
  horizonDays: 14,
  quantityCap: 2000,
  high: 70,
  medium: 40,
  maxQuantity: 1_000_000,
} as const;

function clamp(n: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, n));
}

function plural(n: number, singular: string): string {
  return `${n.toLocaleString("en-US")} ${singular}${n === 1 ? "" : "s"}`;
}

export function levelFor(score: number): Level {
  if (score >= PRIORITY.high) return "High";
  if (score >= PRIORITY.medium) return "Medium";
  return "Low";
}

/** The same sentence the server sends as `priorityReason`. */
export function reasonFor(days: number, quantity: number): string {
  const units = plural(quantity, "unit");
  if (days < 0) return `Overdue by ${plural(-days, "day")}, ${units}.`;
  if (days === 0) return `Due today, ${units}.`;
  if (days === 1) return `Due tomorrow, ${units}.`;
  return `Due in ${plural(days, "day")}, ${units}.`;
}

/** The score an open order with this quantity and due date would get today, or null for an invalid input. */
export function previewPriority(
  quantity: number,
  dueDate: string,
  today: string,
): { score: number; level: Level; reason: string } | null {
  if (!Number.isInteger(quantity) || quantity < 1 || quantity > PRIORITY.maxQuantity) return null;
  if (!isRealDate(dueDate) || !isRealDate(today)) return null;
  const days = daysBetween(today, dueDate);
  const urgency = days <= 0 ? 1 : clamp(1 - days / PRIORITY.horizonDays, 0, 1);
  const size = clamp(Math.log(Math.max(quantity, 1)) / Math.log(PRIORITY.quantityCap), 0, 1);
  const score = Math.round(PRIORITY.dueWeight * urgency) + Math.round(PRIORITY.quantityWeight * size);
  return { score, level: levelFor(score), reason: reasonFor(days, quantity) };
}
