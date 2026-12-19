import { SCORE } from "../config";
import { daysBetween } from "./dates";
import type { Level, Order } from "./types";

export interface PriorityResult {
  score: number;
  level: Level;
  overdue: boolean;
  daysUntilDue: number;
  breakdown: { dueDate: number; quantity: number };
  reason: string;
}

export interface PriorityScorer {
  score(o: Pick<Order, "status" | "quantity" | "dueDate">, today: string): PriorityResult | null;
}

function clamp(n: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, n));
}

export function levelFor(score: number): Level {
  if (score >= SCORE.high) return "High";
  if (score >= SCORE.medium) return "Medium";
  return "Low";
}

function plural(n: number, singular: string): string {
  return `${n.toLocaleString("en-US")} ${singular}${n === 1 ? "" : "s"}`;
}

export function reasonFor(days: number, quantity: number): string {
  const units = plural(quantity, "unit");
  if (days < 0) return `Overdue by ${plural(-days, "day")}, ${units}.`;
  if (days === 0) return `Due today, ${units}.`;
  if (days === 1) return `Due tomorrow, ${units}.`;
  return `Due in ${plural(days, "day")}, ${units}.`;
}

/** A fixed formula, not a model: due-date urgency plus order size. */
export class RuleBasedScorer implements PriorityScorer {
  score(o: Pick<Order, "status" | "quantity" | "dueDate">, today: string): PriorityResult | null {
    if (o.status === "Completed") return null;
    const days = daysBetween(today, o.dueDate);
    const urgency = days <= 0 ? 1 : clamp(1 - days / SCORE.horizonDays, 0, 1);
    const size = clamp(Math.log(Math.max(o.quantity, 1)) / Math.log(SCORE.quantityCap), 0, 1);
    const dueDate = Math.round(SCORE.dueWeight * urgency);
    const quantity = Math.round(SCORE.quantityWeight * size);
    const score = dueDate + quantity;
    return {
      score,
      level: levelFor(score),
      overdue: days < 0,
      daysUntilDue: days,
      breakdown: { dueDate, quantity },
      reason: reasonFor(days, o.quantity),
    };
  }
}
