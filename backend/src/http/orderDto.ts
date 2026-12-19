import { daysBetween } from "../domain/dates";
import type { PriorityScorer } from "../domain/priority";
import type { Level, Order, Status } from "../domain/types";

export interface OrderDto {
  id: string;
  product: string;
  quantity: number;
  status: Status;
  dueDate: string;
  priorityScore: number | null;
  priorityLevel: Level | null;
  overdue: boolean;
  daysUntilDue: number;
  priorityBreakdown: { dueDate: number; quantity: number } | null;
  priorityReason: string | null;
}

/** The API shape of an order. Completed orders carry no score, level, breakdown or reason. */
export function toDto(o: Order, today: string, scorer: PriorityScorer): OrderDto {
  const result = scorer.score(o, today);
  return {
    id: `ORD-${o.id}`,
    product: o.product,
    quantity: o.quantity,
    status: o.status,
    dueDate: o.dueDate,
    priorityScore: result?.score ?? null,
    priorityLevel: result?.level ?? null,
    overdue: result?.overdue ?? false,
    daysUntilDue: result?.daysUntilDue ?? daysBetween(today, o.dueDate),
    priorityBreakdown: result?.breakdown ?? null,
    priorityReason: result?.reason ?? null,
  };
}
