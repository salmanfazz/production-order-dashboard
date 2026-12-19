import type { Pool, PoolClient } from "pg";
import type { OrderEvent, Status } from "../domain/types";

export function createEventRepository(pool: Pool) {
  return {
    async insert(
      c: PoolClient,
      e: { orderId: number; type: OrderEvent["type"]; from: Status | null; to: Status; actor: string },
    ): Promise<void> {
      await c.query(
        // clock_timestamp(), not now(): the real write time keeps concurrent changes in order.
        `INSERT INTO order_events (order_id, type, from_status, to_status, actor, created_at)
         VALUES ($1, $2, $3, $4, $5, clock_timestamp())`,
        [e.orderId, e.type, e.from, e.to, e.actor],
      );
    },

    /** History of one order, newest first. */
    async listByOrder(orderId: number): Promise<OrderEvent[]> {
      const { rows } = await pool.query<OrderEvent>(
        `SELECT id, order_id AS "orderId", type, from_status AS "from", to_status AS "to",
                actor, created_at AS "at"
         FROM order_events WHERE order_id = $1 ORDER BY created_at DESC, id DESC`,
        [orderId],
      );
      return rows;
    },
  };
}
