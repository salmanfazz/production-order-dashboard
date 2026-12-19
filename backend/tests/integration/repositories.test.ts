import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import type { PoolClient } from "pg";
import { createTestDb } from "../helpers/testDb";
import { createOrderRepository, escapeLike } from "../../src/repositories/orderRepository";
import { createEventRepository } from "../../src/repositories/eventRepository";
import { createUserRepository } from "../../src/repositories/userRepository";

type TestDb = Awaited<ReturnType<typeof createTestDb>>;

let db: TestDb;
let orders: ReturnType<typeof createOrderRepository>;
let events: ReturnType<typeof createEventRepository>;
let users: ReturnType<typeof createUserRepository>;

beforeAll(async () => {
  db = await createTestDb();
  orders = createOrderRepository(db.pool);
  events = createEventRepository(db.pool);
  users = createUserRepository(db.pool);
});

beforeEach(async () => {
  await db.reset();
});

afterAll(async () => {
  await db.close();
});

const ids = (list: { id: number }[]) => list.map((o) => o.id);

async function withClient<T>(fn: (c: PoolClient) => Promise<T>): Promise<T> {
  const c = await db.pool.connect();
  try {
    return await fn(c);
  } finally {
    c.release();
  }
}

describe("seed, counts and date handling", () => {
  it("has six orders with the expected counts", async () => {
    expect(await orders.counts()).toEqual({ all: 6, Pending: 3, "In Progress": 2, Completed: 1 });
    expect(await orders.count({})).toBe(6);
  });

  it("returns dueDate of order 1002 as exactly 2026-12-17", async () => {
    const order = await withClient((c) => orders.findById(c, 1002));
    expect(order?.dueDate).toBe("2026-12-17");
  });

  it("returns timestamps as ISO strings taken from the CREATED event", async () => {
    const order = await withClient((c) => orders.findById(c, 1006));
    expect(order).toMatchObject({
      product: "Control panel enclosure",
      quantity: 60,
      status: "Pending",
      createdBy: "planner@demo",
      createdAt: "2026-12-16T08:10:00.000Z",
      updatedAt: "2026-12-16T08:10:00.000Z",
    });
    const moved = await withClient((c) => orders.findById(c, 1001));
    expect(moved?.createdAt).toBe("2026-12-10T08:40:00.000Z");
    expect(moved?.updatedAt).toBe("2026-12-14T07:55:00.000Z");
  });

  it("reset() restores the seed after changes", async () => {
    await withClient((c) => orders.insert(c, { product: "Extra", quantity: 1, dueDate: "2027-01-01", createdBy: "x" }));
    expect(await orders.count({})).toBe(7);
    await db.reset();
    expect(await orders.count({})).toBe(6);
  });
});

describe("escapeLike", () => {
  it("escapes backslash, percent and underscore", () => {
    expect(escapeLike("50%_off\\now")).toBe("50\\%\\_off\\\\now");
    expect(escapeLike("plain")).toBe("plain");
  });
});

describe("search", () => {
  it("matches product name case-insensitively", async () => {
    expect(ids(await orders.listOpen({ q: "hinge" }))).toEqual([1003]);
    expect(ids(await orders.listOpen({ q: "HINGE" }))).toEqual([1003]);
  });

  it("matches the order reference ORD-1002", async () => {
    expect(ids(await orders.listOpen({ q: "ORD-1002" }))).toEqual([1002]);
  });

  it("treats % and _ as literal characters", async () => {
    expect(await orders.listOpen({ q: "%" })).toEqual([]);
    expect(await orders.listOpen({ q: "_" })).toEqual([]);
    expect(await orders.count({ q: "%" })).toBe(0);
  });

  it("matches a literal % once one exists in a product name", async () => {
    await withClient((c) => orders.insert(c, { product: "50% alloy_bar", quantity: 5, dueDate: "2027-01-01", createdBy: "x" }));
    expect(ids(await orders.listOpen({ q: "50%" }))).toEqual([1007]);
    expect(ids(await orders.listOpen({ q: "y_b" }))).toEqual([1007]);
    expect(await orders.listOpen({ q: "5_ alloy" })).toEqual([]);
  });
});

describe("listing", () => {
  it("listOpen returns only Pending and In Progress by default, and honours status", async () => {
    expect(ids(await orders.listOpen({})).sort()).toEqual([1001, 1002, 1003, 1004, 1006]);
    expect(ids(await orders.listOpen({ status: "open" })).sort()).toEqual([1001, 1002, 1003, 1004, 1006]);
    expect(ids(await orders.listOpen({ status: "Pending" })).sort()).toEqual([1002, 1003, 1006]);
    expect(await orders.listOpen({ status: "Completed" })).toEqual([]);
  });

  it("listPage sorts by due date and by newest, and reverses", async () => {
    const page = { limit: 10, offset: 0 };
    expect(ids(await orders.listPage({}, { sort: "due", reverse: false, ...page }))).toEqual([1005, 1004, 1002, 1006, 1001, 1003]);
    expect(ids(await orders.listPage({}, { sort: "due", reverse: true, ...page }))).toEqual([1003, 1001, 1006, 1002, 1004, 1005]);
    expect(ids(await orders.listPage({}, { sort: "newest", reverse: false, ...page }))).toEqual([1006, 1003, 1002, 1001, 1004, 1005]);
    expect(ids(await orders.listPage({}, { sort: "newest", reverse: true, ...page }))).toEqual([1005, 1004, 1001, 1002, 1003, 1006]);
  });

  it("listPage applies limit, offset and filters", async () => {
    expect(ids(await orders.listPage({}, { sort: "due", reverse: false, limit: 2, offset: 2 }))).toEqual([1002, 1006]);
    expect(ids(await orders.listPage({ status: "Completed" }, { sort: "due", reverse: false, limit: 5, offset: 0 }))).toEqual([1005]);
    expect(ids(await orders.listPage({ status: "open", q: "ORD-1004" }, { sort: "due", reverse: false, limit: 5, offset: 0 }))).toEqual([1004]);
    expect(await orders.listPage({}, { sort: "due", reverse: false, limit: 2, offset: 50 })).toEqual([]);
    expect(await orders.count({ status: "open" })).toBe(5);
    expect(await orders.count({ status: "In Progress" })).toBe(2);
  });

  it("listCompleted returns Completed orders by due date with offset", async () => {
    await withClient(async (c) => {
      await orders.updateStatus(c, 1004, "Completed");
    });
    expect(ids(await orders.listCompleted({}, { reverse: false, limit: 10, offset: 0 }))).toEqual([1005, 1004]);
    expect(ids(await orders.listCompleted({}, { reverse: true, limit: 10, offset: 0 }))).toEqual([1004, 1005]);
    expect(ids(await orders.listCompleted({}, { reverse: false, limit: 10, offset: 1 }))).toEqual([1004]);
    expect(ids(await orders.listCompleted({ q: "brass" }, { reverse: false, limit: 10, offset: 0 }))).toEqual([1005]);
  });

  it("counts() totals every order by status", async () => {
    await withClient((c) => orders.updateStatus(c, 1002, "In Progress"));
    expect(await orders.counts()).toEqual({ all: 6, Pending: 2, "In Progress": 3, Completed: 1 });
  });
});

describe("writes", () => {
  it("insert returns order 1007, Pending, created by the given user", async () => {
    const created = await withClient((c) =>
      orders.insert(c, { product: "Gasket", quantity: 10, dueDate: "2027-02-01", createdBy: "manager@example.com" }),
    );
    expect(created).toMatchObject({
      id: 1007,
      product: "Gasket",
      quantity: 10,
      status: "Pending",
      dueDate: "2027-02-01",
      createdBy: "manager@example.com",
    });
    expect(new Date(created.createdAt).toISOString()).toBe(created.createdAt);
  });

  it("findById returns null for a missing order", async () => {
    expect(await withClient((c) => orders.findById(c, 9999))).toBeNull();
  });

  describe("findById row locking", () => {
    const tryLock = (c: PoolClient) => c.query("SELECT 1 FROM orders WHERE id = 1002 FOR UPDATE NOWAIT");

    async function withTwoClients(fn: (c1: PoolClient, c2: PoolClient) => Promise<void>): Promise<void> {
      const c1 = await db.pool.connect();
      const c2 = await db.pool.connect();
      try {
        await fn(c1, c2);
      } finally {
        await c1.query("ROLLBACK").catch(() => undefined);
        await c2.query("ROLLBACK").catch(() => undefined);
        c1.release();
        c2.release();
      }
    }

    it("forUpdate holds the lock until the transaction ends", async () => {
      await withTwoClients(async (c1, c2) => {
        await c1.query("BEGIN");
        const locked = await orders.findById(c1, 1002, true);
        expect(locked?.id).toBe(1002);

        await c2.query("BEGIN");
        await expect(tryLock(c2)).rejects.toMatchObject({ code: "55P03" });
        await c2.query("ROLLBACK");

        await c1.query("ROLLBACK");
        await c2.query("BEGIN");
        await expect(tryLock(c2)).resolves.toBeDefined();
      });
    });

    it("without forUpdate the row is not locked", async () => {
      await withTwoClients(async (c1, c2) => {
        await c1.query("BEGIN");
        const found = await orders.findById(c1, 1002);
        expect(found?.id).toBe(1002);

        await c2.query("BEGIN");
        await expect(tryLock(c2)).resolves.toBeDefined();
      });
    });
  });

  it("updateStatus changes the status and updated_at", async () => {
    const updated = await withClient((c) => orders.updateStatus(c, 1002, "In Progress"));
    expect(updated.status).toBe("In Progress");
    expect(new Date(updated.updatedAt).getTime()).toBeGreaterThan(new Date("2026-12-15T16:20:00Z").getTime());
    expect(updated.createdAt).toBe("2026-12-15T16:20:00.000Z");
  });

  it("updateStatus stamps the real write time, not the transaction start", async () => {
    const result = await withClient(async (c) => {
      await c.query("BEGIN");
      const started = await c.query<{ t: number }>("SELECT (extract(epoch FROM now()) * 1000)::float8 AS t");
      await c.query("SELECT pg_sleep(0.05)");
      const updated = await orders.updateStatus(c, 1002, "In Progress");
      await events.insert(c, { orderId: 1002, type: "STATUS_CHANGED", from: "Pending", to: "In Progress", actor: "a@b.c" });
      const ev = await c.query<{ created_at: string }>(
        "SELECT created_at FROM order_events WHERE order_id = 1002 ORDER BY id DESC LIMIT 1",
      );
      await c.query("COMMIT");
      return { started: started.rows[0]!.t, updated: new Date(updated.updatedAt).getTime(), ev: new Date(ev.rows[0]!.created_at).getTime() };
    });
    expect(result.updated).toBeGreaterThanOrEqual(result.started + 40);
    expect(result.ev).toBeGreaterThanOrEqual(result.started + 40);
  });

  it("updateStatus on a missing order throws", async () => {
    await expect(withClient((c) => orders.updateStatus(c, 9999, "Completed"))).rejects.toThrow();
  });
});

describe("events", () => {
  it("lists the history of order 1001 newest first", async () => {
    const list = await events.listByOrder(1001);
    expect(list).toHaveLength(2);
    expect(list.map((e) => [e.type, e.from, e.to, e.actor, e.at])).toEqual([
      ["STATUS_CHANGED", "Pending", "In Progress", "manager@demo", "2026-12-14T07:55:00.000Z"],
      ["CREATED", null, "Pending", "planner@demo", "2026-12-10T08:40:00.000Z"],
    ]);
    expect(list[0]?.orderId).toBe(1001);
    expect(typeof list[0]?.id).toBe("number");
  });

  it("lists three events for order 1005 and none for an unknown order", async () => {
    expect((await events.listByOrder(1005)).map((e) => e.to)).toEqual(["Completed", "In Progress", "Pending"]);
    expect(await events.listByOrder(9999)).toEqual([]);
  });

  it("insert adds an event that becomes the newest", async () => {
    await withClient((c) =>
      events.insert(c, { orderId: 1002, type: "STATUS_CHANGED", from: "Pending", to: "In Progress", actor: "manager@example.com" }),
    );
    const list = await events.listByOrder(1002);
    expect(list).toHaveLength(2);
    expect(list[0]).toMatchObject({ type: "STATUS_CHANGED", from: "Pending", to: "In Progress", actor: "manager@example.com" });
  });
});

describe("users", () => {
  it("finds a user by email, or null", async () => {
    await db.pool.query("INSERT INTO users (email, password_hash, role) VALUES ($1, $2, $3)", [
      "manager@example.com",
      "hash-value",
      "manager",
    ]);
    expect(await users.findByEmail("manager@example.com")).toEqual({
      email: "manager@example.com",
      passwordHash: "hash-value",
      role: "manager",
    });
    expect(await users.findByEmail("nobody@example.com")).toBeNull();
  });
});

describe("test database isolation", () => {
  it("two helpers get separate schemas and both work in parallel", async () => {
    const other = await createTestDb();
    try {
      const otherOrders = createOrderRepository(other.pool);
      await withClient((c) => orders.insert(c, { product: "Only here", quantity: 1, dueDate: "2027-01-01", createdBy: "x" }));
      expect(await otherOrders.count({})).toBe(6);
      expect(await orders.count({})).toBe(7);
    } finally {
      await other.close();
    }
  });
});
