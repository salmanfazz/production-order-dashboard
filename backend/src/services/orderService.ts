import type { Pool, PoolClient } from "pg";
import { canTransition } from "../domain/status";
import type { PriorityScorer } from "../domain/priority";
import type { Counts, Order, OrderEvent, Status } from "../domain/types";
import { AppError } from "../http/errors";
import { formatOrderId } from "../http/orderId";
import { toDto, type OrderDto } from "../http/orderDto";
import type { createEventRepository } from "../repositories/eventRepository";
import type { OrderFilter, createOrderRepository } from "../repositories/orderRepository";
import type { ListQuery } from "../validation/schemas";
import { planPriorityPage, rankOpen } from "./priorityPaging";

export type OrderRepository = ReturnType<typeof createOrderRepository>;

export type EventRepository = ReturnType<typeof createEventRepository>;

export interface OrderServiceDeps {
  pool: Pool;
  orders: OrderRepository;
  events: EventRepository;
  scorer: PriorityScorer;
}

export interface ListResult {
  items: OrderDto[];
  page: number;
  pageSize: number;
  total: number;
  counts: Counts;
}

/** The API shape of a history entry: `orderId` is shown as ORD-n. */
export interface HistoryEventDto extends Omit<OrderEvent, "orderId"> {
  orderId: string;
}

export interface HistoryResult {
  events: HistoryEventDto[];
  total: number;
}

const NOT_FOUND = "Order not found.";

export function createOrderService(deps: OrderServiceDeps) {
  const { pool, orders, events, scorer } = deps;

  /** Runs `fn` in one transaction: COMMIT on success, ROLLBACK on any error, client always released. */
  async function inTransaction<T>(fn: (c: PoolClient) => Promise<T>): Promise<T> {
    const c = await pool.connect();
    let broken = false;
    try {
      await c.query("BEGIN");
      const result = await fn(c);
      await c.query("COMMIT");
      return result;
    } catch (err) {
      // If even ROLLBACK fails the connection is unusable: release it as broken so the pool drops it.
      await c.query("ROLLBACK").catch(() => {
        broken = true;
      });
      throw err;
    } finally {
      c.release(broken);
    }
  }

  async function pageByPriority(q: ListQuery, filter: OrderFilter, today: string): Promise<{ rows: Order[]; total: number }> {
    const reverse = q.dir === "reverse";
    // Open rows are only needed when the filter allows them; Completed rows only when it allows those.
    const wantOpen = filter.status !== "Completed";
    const wantCompleted = filter.status === undefined || filter.status === "Completed";
    const completedFilter: OrderFilter = { ...filter, status: "Completed" };

    const [open, completedTotal] = await Promise.all([
      wantOpen ? orders.listOpen(filter) : Promise.resolve<Order[]>([]),
      wantCompleted ? orders.count(completedFilter) : Promise.resolve(0),
    ]);
    const ranked = rankOpen(open, (o) => scorer.score(o, today)?.score ?? 0);
    const plan = planPriorityPage(ranked, completedTotal, { reverse, page: q.page, pageSize: q.pageSize });
    const completed = plan.completed.limit > 0 ? await orders.listCompleted(completedFilter, plan.completed) : [];
    return {
      rows: plan.completedFirst ? [...completed, ...plan.open] : [...plan.open, ...completed],
      total: ranked.length + completedTotal,
    };
  }

  return {
    async create(
      input: { product: string; quantity: number; dueDate: string },
      actor: string,
      today: string,
    ): Promise<OrderDto> {
      const order = await inTransaction(async (c) => {
        const created = await orders.insert(c, { ...input, createdBy: actor });
        await events.insert(c, { orderId: created.id, type: "CREATED", from: null, to: "Pending", actor });
        return created;
      });
      return toDto(order, today, scorer);
    },

    async changeStatus(id: number, status: Status, actor: string, today: string): Promise<OrderDto> {
      const updated = await inTransaction(async (c) => {
        // FOR UPDATE: a concurrent change to the same order waits here and then sees the new status.
        const current = await orders.findById(c, id, true);
        if (!current) throw new AppError(404, NOT_FOUND);
        if (!canTransition(current.status, status)) {
          throw new AppError(409, `Cannot change status from ${current.status} to ${status}.`);
        }
        const next = await orders.updateStatus(c, id, status);
        await events.insert(c, { orderId: id, type: "STATUS_CHANGED", from: current.status, to: status, actor });
        return next;
      });
      return toDto(updated, today, scorer);
    },

    async history(id: number): Promise<HistoryResult> {
      const c = await pool.connect();
      try {
        if (!(await orders.findById(c, id))) throw new AppError(404, NOT_FOUND);
      } finally {
        c.release();
      }
      const list = await events.listByOrder(id);
      return { events: list.map((e) => ({ ...e, orderId: formatOrderId(e.orderId) })), total: list.length };
    },

    async list(q: ListQuery, today: string): Promise<ListResult> {
      const filter: OrderFilter = {};
      if (q.status) filter.status = q.status;
      if (q.q) filter.q = q.q;
      if (q.dueFrom) filter.dueFrom = q.dueFrom;
      if (q.dueTo) filter.dueTo = q.dueTo;

      let paged: { rows: Order[]; total: number };
      if (q.sort === "priority") {
        paged = await pageByPriority(q, filter, today);
      } else {
        const [rows, total] = await Promise.all([
          orders.listPage(filter, {
            sort: q.sort,
            reverse: q.dir === "reverse",
            limit: q.pageSize,
            offset: (q.page - 1) * q.pageSize,
          }),
          orders.count(filter),
        ]);
        paged = { rows, total };
      }
      const counts = await orders.counts();
      return {
        items: paged.rows.map((o) => toDto(o, today, scorer)),
        page: q.page,
        pageSize: q.pageSize,
        total: paged.total,
        counts,
      };
    },
  };
}

export type OrderService = ReturnType<typeof createOrderService>;
