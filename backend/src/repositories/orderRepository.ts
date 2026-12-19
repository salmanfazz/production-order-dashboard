import type { Pool, PoolClient } from "pg";
import type { Counts, Order, Status } from "../domain/types";

/** The sort keys `listPage` handles (every list sort except `priority`, which is scored in memory). */
export type PageSort = "due" | "id" | "product" | "quantity" | "status" | "newest";

export interface OrderFilter {
  status?: Status | "open";
  q?: string;
  /** Inclusive due-date range, YYYY-MM-DD. Either end may be left out. */
  dueFrom?: string;
  dueTo?: string;
}

const COLUMNS = `id, product_name AS product, quantity, status, due_date AS "dueDate",
  created_at AS "createdAt", updated_at AS "updatedAt", created_by AS "createdBy"`;

/** Escapes `\`, `%` and `_` so user text is matched literally by LIKE/ILIKE with ESCAPE '\'. */
export function escapeLike(s: string): string {
  return s.replace(/[\\%_]/g, (ch) => `\\${ch}`);
}

/** Builds a parameterised WHERE clause. `base` is an always-on condition, e.g. "status <> 'Completed'". */
function where(f: OrderFilter, base?: string): { sql: string; params: unknown[] } {
  const conditions: string[] = base ? [base] : [];
  const params: unknown[] = [];
  if (f.status === "open") {
    conditions.push("status <> 'Completed'");
  } else if (f.status) {
    params.push(f.status);
    conditions.push(`status = $${params.length}`);
  }
  const q = f.q?.trim();
  if (q) {
    params.push(`%${escapeLike(q)}%`);
    const n = params.length;
    conditions.push(`(('ORD-' || id::text) ILIKE $${n} ESCAPE '\\' OR product_name ILIKE $${n} ESCAPE '\\')`);
  }
  if (f.dueFrom) {
    params.push(f.dueFrom);
    conditions.push(`due_date >= $${params.length}`);
  }
  if (f.dueTo) {
    params.push(f.dueTo);
    conditions.push(`due_date <= $${params.length}`);
  }
  return { sql: conditions.length ? `WHERE ${conditions.join(" AND ")}` : "", params };
}

export function createOrderRepository(pool: Pool) {
  return {
    async insert(
      c: PoolClient,
      i: { product: string; quantity: number; dueDate: string; createdBy: string },
    ): Promise<Order> {
      const { rows } = await c.query<Order>(
        // clock_timestamp(), not now(): now() is the transaction start, which can order concurrent writes wrongly.
        `INSERT INTO orders (product_name, quantity, status, due_date, created_by, created_at, updated_at)
         VALUES ($1, $2, 'Pending', $3, $4, clock_timestamp(), clock_timestamp()) RETURNING ${COLUMNS}`,
        [i.product, i.quantity, i.dueDate, i.createdBy],
      );
      return rows[0] as Order;
    },

    async findById(c: PoolClient, id: number, forUpdate = false): Promise<Order | null> {
      const { rows } = await c.query<Order>(
        `SELECT ${COLUMNS} FROM orders WHERE id = $1${forUpdate ? " FOR UPDATE" : ""}`,
        [id],
      );
      return rows[0] ?? null;
    },

    async updateStatus(c: PoolClient, id: number, status: Status): Promise<Order> {
      const { rows } = await c.query<Order>(
        `UPDATE orders SET status = $2, updated_at = clock_timestamp() WHERE id = $1 RETURNING ${COLUMNS}`,
        [id, status],
      );
      const row = rows[0];
      if (!row) throw new Error(`Order ${id} not found`);
      return row;
    },

    /** Open orders (not Completed) matching the filter, unpaged, for in-memory scoring. */
    async listOpen(f: OrderFilter): Promise<Order[]> {
      const w = where(f, "status <> 'Completed'");
      const { rows } = await pool.query<Order>(
        `SELECT ${COLUMNS} FROM orders ${w.sql} ORDER BY due_date ASC, id ASC`,
        w.params,
      );
      return rows;
    },

    async listPage(
      f: OrderFilter,
      o: { sort: PageSort; reverse: boolean; limit: number; offset: number },
    ): Promise<Order[]> {
      const w = where(f);
      // Each key has a natural first direction; `reverse` flips the whole order, tie-break included.
      //   due: soonest first   id: lowest first   product: A to Z   status: Pending, In Progress, Completed
      //   quantity: largest first   newest: latest created first
      const asc = o.reverse ? "DESC" : "ASC";
      const desc = o.reverse ? "ASC" : "DESC";
      const orders: Record<PageSort, string> = {
        due: `due_date ${asc}, id ${asc}`,
        id: `id ${asc}`,
        product: `lower(product_name) ${asc}, id ${asc}`,
        quantity: `quantity ${desc}, id ${desc}`,
        status: `CASE status WHEN 'Pending' THEN 0 WHEN 'In Progress' THEN 1 ELSE 2 END ${asc}, id ${asc}`,
        newest: `created_at ${desc}, id ${desc}`,
      };
      const order = orders[o.sort];
      const { rows } = await pool.query<Order>(
        `SELECT ${COLUMNS} FROM orders ${w.sql} ORDER BY ${order}
         LIMIT $${w.params.length + 1} OFFSET $${w.params.length + 2}`,
        [...w.params, o.limit, o.offset],
      );
      return rows;
    },

    /** Completed orders matching the search, by due date (soonest first unless reversed). */
    async listCompleted(
      f: OrderFilter,
      o: { reverse: boolean; limit: number; offset: number },
    ): Promise<Order[]> {
      const w = where(f, "status = 'Completed'");
      const dir = o.reverse ? "DESC" : "ASC";
      const { rows } = await pool.query<Order>(
        `SELECT ${COLUMNS} FROM orders ${w.sql} ORDER BY due_date ${dir}, id ${dir}
         LIMIT $${w.params.length + 1} OFFSET $${w.params.length + 2}`,
        [...w.params, o.limit, o.offset],
      );
      return rows;
    },

    async count(f: OrderFilter): Promise<number> {
      const w = where(f);
      const { rows } = await pool.query<{ n: number }>(`SELECT count(*)::int AS n FROM orders ${w.sql}`, w.params);
      return rows[0]?.n ?? 0;
    },

    /** Totals per status, for the filter buttons. Takes no filter: it ignores status and search. */
    async counts(): Promise<Counts> {
      const { rows } = await pool.query<Counts>(
        `SELECT count(*)::int AS "all",
                (count(*) FILTER (WHERE status = 'Pending'))::int AS "Pending",
                (count(*) FILTER (WHERE status = 'In Progress'))::int AS "In Progress",
                (count(*) FILTER (WHERE status = 'Completed'))::int AS "Completed"
         FROM orders`,
      );
      return rows[0] as Counts;
    },
  };
}
