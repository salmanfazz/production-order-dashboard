import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import request from "supertest";
import bcrypt from "bcryptjs";
import type { Express } from "express";
import { createApp } from "../../src/app";
import { RuleBasedScorer } from "../../src/domain/priority";
import { createTestDb, type TestDb } from "../helpers/testDb";

const NOW = new Date("2026-12-16T09:30:00Z");
const EMAIL = "manager@example.com";
const PASSWORD = "demo-password-123";
const NEW_ORDER = { product: "Gear housing", quantity: 100, dueDate: "2026-12-20" };

let db: TestDb;
let app: Express;
let token: string;
let logged: string[] = [];

beforeAll(async () => {
  db = await createTestDb();
  app = createApp(
    {
      pool: db.pool,
      clock: () => NOW,
      jwtSecret: "test-secret",
      frontendOrigin: "http://localhost:5173",
      scorer: new RuleBasedScorer(),
    },
    { log: (line) => logged.push(line) },
  );
});

beforeEach(async () => {
  logged = [];
  await db.reset();
  const hash = await bcrypt.hash(PASSWORD, 4);
  await db.pool.query(`INSERT INTO users (email, password_hash, role) VALUES ($1, $2, 'manager')`, [EMAIL, hash]);
  const res = await request(app).post("/api/auth/login").send({ email: EMAIL, password: PASSWORD });
  token = res.body.data.token;
});

afterAll(async () => {
  await db.close();
});

const auth = (r: request.Test) => r.set("Authorization", `Bearer ${token}`);
const create = (body: unknown = NEW_ORDER) => auth(request(app).post("/api/orders")).send(body as object);
const patch = (id: string, body: unknown) => auth(request(app).patch(`/api/orders/${id}`)).send(body as object);
const history = (id: string) => auth(request(app).get(`/api/orders/${id}/history`));
const dbEvents = async (orderId: number) =>
  (
    await db.pool.query(
      `SELECT type, from_status AS "from", to_status AS "to", actor FROM order_events WHERE order_id = $1 ORDER BY id`,
      [orderId],
    )
  ).rows;

describe("POST /api/orders", () => {
  it("requires a token", async () => {
    const res = await request(app).post("/api/orders").send(NEW_ORDER);
    expect(res.status).toBe(401);
    expect(res.body.data).toBeNull();
  });

  it("creates a Pending order, returns 201 with the score fields, and writes a CREATED row", async () => {
    const res = await create();
    expect(res.status).toBe(201);
    expect(res.body.code).toBe(201);
    expect(res.body.guid).toBe(res.headers["x-request-id"]);
    expect(res.body.data).toEqual({
      id: "ORD-1007",
      product: "Gear housing",
      quantity: 100,
      status: "Pending",
      dueDate: "2026-12-20",
      priorityScore: 69,
      priorityLevel: "Medium",
      overdue: false,
      daysUntilDue: 4,
      priorityBreakdown: { dueDate: 57, quantity: 12 },
      priorityReason: "Due in 4 days, 100 units.",
    });

    const h = await history("ORD-1007");
    expect(h.status).toBe(200);
    expect(h.body.data.total).toBe(1);
    expect(h.body.data.events[0]).toMatchObject({
      orderId: "ORD-1007",
      type: "CREATED",
      from: null,
      to: "Pending",
      actor: EMAIL,
    });
    const row = await db.pool.query("SELECT created_by FROM orders WHERE id = 1007");
    expect(row.rows[0].created_by).toBe(EMAIL);
  });

  it("trims the product name and accepts a due date of today", async () => {
    const res = await create({ product: "  Bolt  ", quantity: 1, dueDate: "2026-12-16" });
    expect(res.status).toBe(201);
    expect(res.body.data.product).toBe("Bolt");
  });

  it("rejects a past due date with a 400 that names the due date", async () => {
    const res = await create({ ...NEW_ORDER, dueDate: "2026-12-15" });
    expect(res.status).toBe(400);
    expect(res.body.code).toBe(400);
    expect(res.body.info).toBe("The due date is in the past. Pick today or later.");
    expect(res.body.data).toBeNull();
    expect((await db.pool.query("SELECT count(*)::int AS n FROM orders")).rows[0].n).toBe(6);
  });

  it.each([0, -3, 1.5, "5", null])("rejects quantity %j with a 400", async (quantity) => {
    const res = await create({ ...NEW_ORDER, quantity });
    expect(res.status).toBe(400);
    expect(res.body.info).toBe("Enter a whole number greater than zero.");
  });

  it.each([1_000_001, 1e30])("rejects quantity %j with a 400 that names the 1,000,000 maximum", async (quantity) => {
    const res = await create({ ...NEW_ORDER, quantity });
    expect(res.status).toBe(400);
    expect(res.body.info).toBe("The maximum quantity is 1,000,000.");
    expect((await db.pool.query("SELECT count(*)::int AS n FROM orders")).rows[0].n).toBe(6);
  });

  it("rejects an empty product, a missing body and malformed JSON with a 400", async () => {
    expect((await create({ ...NEW_ORDER, product: "   " })).body.info).toBe("Enter a product name.");
    const none = await auth(request(app).post("/api/orders"));
    expect(none.status).toBe(400);
    const bad = await auth(request(app).post("/api/orders")).set("Content-Type", "application/json").send("{oops");
    expect(bad.status).toBe(400);
    expect(bad.body.info).toBe("Request body is not valid JSON.");
  });
});

describe("PATCH /api/orders/:id", () => {
  it("requires a token", async () => {
    const res = await request(app).patch("/api/orders/ORD-1002").send({ status: "In Progress" });
    expect(res.status).toBe(401);
  });

  it("moves Pending to In Progress and writes a STATUS_CHANGED row", async () => {
    const res = await patch("ORD-1002", { status: "In Progress" });
    expect(res.status).toBe(200);
    expect(res.body.data).toMatchObject({ id: "ORD-1002", status: "In Progress" });
    expect(typeof res.body.data.priorityScore).toBe("number");
    expect(await dbEvents(1002)).toEqual([
      { type: "CREATED", from: null, to: "Pending", actor: "planner@demo" },
      { type: "STATUS_CHANGED", from: "Pending", to: "In Progress", actor: EMAIL },
    ]);
  });

  it("completes an order and drops its score", async () => {
    const done = await patch("ORD-1001", { status: "Completed" });
    expect(done.status).toBe(200);
    expect(done.body.data).toMatchObject({
      status: "Completed",
      priorityScore: null,
      priorityLevel: null,
      priorityBreakdown: null,
      priorityReason: null,
      overdue: false,
    });
  });

  it.each(["In Progress", "Pending", "Completed"])(
    "returns 409 for Completed to %s and leaves the order and its history unchanged",
    async (to) => {
      const before = await dbEvents(1005);
      const res = await patch("ORD-1005", { status: to });
      expect(res.status).toBe(409);
      expect(res.body.code).toBe(409);
      expect(res.body.info).toBe(`Cannot change status from Completed to ${to}.`);
      expect(res.body.data).toBeNull();
      expect((await db.pool.query("SELECT status FROM orders WHERE id = 1005")).rows[0].status).toBe("Completed");
      expect(await dbEvents(1005)).toEqual(before);
    },
  );

  it("keeps a Completed order Completed after it was completed through the API", async () => {
    expect((await patch("ORD-1001", { status: "Completed" })).status).toBe(200);
    const afterComplete = await dbEvents(1001);
    const back = await patch("ORD-1001", { status: "In Progress" });
    expect(back.status).toBe(409);
    expect(back.body.info).toBe("Cannot change status from Completed to In Progress.");
    expect(await dbEvents(1001)).toEqual(afterComplete);
    expect(afterComplete.at(-1)).toEqual({ type: "STATUS_CHANGED", from: "In Progress", to: "Completed", actor: EMAIL });
  });

  it("returns 409 for Pending to Completed and leaves the order and history unchanged", async () => {
    const res = await patch("ORD-1002", { status: "Completed" });
    expect(res.status).toBe(409);
    expect(res.body.code).toBe(409);
    expect(res.body.info).toBe("Cannot change status from Pending to Completed.");
    expect(res.body.data).toBeNull();
    expect((await db.pool.query("SELECT status FROM orders WHERE id = 1002")).rows[0].status).toBe("Pending");
    expect(await dbEvents(1002)).toHaveLength(1);
  });

  it("returns 409 for the same status", async () => {
    const res = await patch("ORD-1002", { status: "Pending" });
    expect(res.status).toBe(409);
    expect(res.body.info).toBe("Cannot change status from Pending to Pending.");
  });

  it("returns 404 for an unknown order", async () => {
    const res = await patch("ORD-9999", { status: "In Progress" });
    expect(res.status).toBe(404);
    expect(res.body.info).toBe("Order not found.");
    expect(res.body.data).toBeNull();
  });

  it.each(["abc", "ORD-", "1001", "ord-1001", "ORD-0", "ORD-01002", "ORD--1", "ORD-99999999999999999999"])(
    "returns 404 for the malformed id %j",
    async (id) => {
      const res = await patch(encodeURIComponent(id), { status: "In Progress" });
      expect(res.status).toBe(404);
      expect(res.body.info).toBe("Order not found.");
    },
  );

  it("returns 404, not 500, for an id with a malformed percent-escape", async () => {
    const res = await auth(request(app).patch("/api/orders/%E0%A4%A")).send({ status: "In Progress" });
    expect(res.status).toBe(404);
    expect(res.body.code).toBe(404);
    expect(res.body.info).toBe("Order not found.");
    expect(res.body.data).toBeNull();
    expect(logged.filter((l) => l.includes("ERROR"))).toEqual([]);
  });

  it("validates the status before the transition rules: 400, never 409", async () => {
    for (const body of [{ status: "Done" }, { status: "pending" }, { status: 3 }, {}, undefined]) {
      const res = await patch("ORD-1002", body);
      expect(res.status).toBe(400);
      expect(res.body.info).toBe("Pick a valid status.");
    }
    expect(await dbEvents(1002)).toHaveLength(1);
  });

  it("records each change in order, newest first in the history", async () => {
    await patch("ORD-1002", { status: "In Progress" });
    await patch("ORD-1002", { status: "Pending" });
    await patch("ORD-1002", { status: "In Progress" });
    await patch("ORD-1002", { status: "Completed" });
    const res = await history("ORD-1002");
    expect(res.body.data.total).toBe(5);
    expect(res.body.data.events.map((e: { to: string }) => e.to)).toEqual([
      "Completed",
      "In Progress",
      "Pending",
      "In Progress",
      "Pending",
    ]);
  });

  it("lets only one of two simultaneous changes win", async () => {
    // A slow history insert keeps the first transaction open between its read and its commit,
    // so without the row lock the second request would read the stale Pending status too.
    await db.pool.query(`
      CREATE FUNCTION slow_event_insert() RETURNS trigger LANGUAGE plpgsql AS $$
      BEGIN PERFORM pg_sleep(0.3); RETURN NEW; END $$`);
    await db.pool.query(
      `CREATE TRIGGER slow_event_insert BEFORE INSERT ON order_events FOR EACH ROW EXECUTE FUNCTION slow_event_insert()`,
    );
    let a: request.Response;
    let b: request.Response;
    try {
      [a, b] = await Promise.all([
        patch("ORD-1002", { status: "In Progress" }),
        patch("ORD-1002", { status: "In Progress" }),
      ]);
    } finally {
      await db.pool.query("DROP TRIGGER IF EXISTS slow_event_insert ON order_events");
      await db.pool.query("DROP FUNCTION IF EXISTS slow_event_insert()");
    }
    expect([a.status, b.status].sort()).toEqual([200, 409]);
    const loser = a.status === 409 ? a : b;
    expect(loser.body.info).toBe("Cannot change status from In Progress to In Progress.");
    expect(await dbEvents(1002)).toEqual([
      { type: "CREATED", from: null, to: "Pending", actor: "planner@demo" },
      { type: "STATUS_CHANGED", from: "Pending", to: "In Progress", actor: EMAIL },
    ]);
  });

  it("lets only one of two conflicting overlapping changes win", async () => {
    // From In Progress, Pending and Completed are each legal, but after either one the other is illegal.
    const [a, b] = await Promise.all([
      patch("ORD-1001", { status: "Pending" }),
      patch("ORD-1001", { status: "Completed" }),
    ]);
    expect([a.status, b.status].sort()).toEqual([200, 409]);
    const changes = (await dbEvents(1001)).filter((e) => e.type === "STATUS_CHANGED" && e.actor === EMAIL);
    expect(changes).toHaveLength(1);
    expect(changes[0]).toMatchObject({ from: "In Progress", to: a.status === 200 ? "Pending" : "Completed" });
  });
});

describe("rollback", () => {
  async function withFailingEventInsert(fn: () => Promise<void>): Promise<void> {
    await db.pool.query(`
      CREATE FUNCTION fail_event_insert() RETURNS trigger LANGUAGE plpgsql AS $$
      BEGIN RAISE EXCEPTION 'test: history insert failed'; END $$`);
    await db.pool.query(
      `CREATE TRIGGER fail_event_insert BEFORE INSERT ON order_events FOR EACH ROW EXECUTE FUNCTION fail_event_insert()`,
    );
    try {
      await fn();
    } finally {
      await db.pool.query("DROP TRIGGER IF EXISTS fail_event_insert ON order_events");
      await db.pool.query("DROP FUNCTION IF EXISTS fail_event_insert()");
    }
  }

  it("a failing history insert makes PATCH return 500 and leaves the order Pending", async () => {
    await withFailingEventInsert(async () => {
      const res = await patch("ORD-1002", { status: "In Progress" });
      expect(res.status).toBe(500);
      expect(res.body.info).toBe("Something went wrong.");
      expect(res.body.data).toBeNull();
      expect(JSON.stringify(res.body)).not.toContain("history insert failed");
    });
    const row = await db.pool.query("SELECT status, updated_at FROM orders WHERE id = 1002");
    expect(row.rows[0].status).toBe("Pending");
    expect(await dbEvents(1002)).toHaveLength(1);
    expect(logged.some((l) => l.includes("history insert failed"))).toBe(true);
    // The connection went back to the pool: the next change works.
    expect((await patch("ORD-1002", { status: "In Progress" })).status).toBe(200);
  });

  it("a failing history insert makes POST return 500 and creates no order", async () => {
    await withFailingEventInsert(async () => {
      const res = await create();
      expect(res.status).toBe(500);
    });
    expect((await db.pool.query("SELECT count(*)::int AS n FROM orders")).rows[0].n).toBe(6);
  });

  it("does not leak connections across many failures", async () => {
    await withFailingEventInsert(async () => {
      for (let i = 0; i < 15; i++) {
        expect((await patch("ORD-1002", { status: "In Progress" })).status).toBe(500);
      }
    });
    expect((await patch("ORD-1002", { status: "In Progress" })).status).toBe(200);
  });
});

describe("GET /api/orders/:id/history", () => {
  it("requires a token", async () => {
    expect((await request(app).get("/api/orders/ORD-1001/history")).status).toBe(401);
  });

  it("returns ORD-1001 newest first with the total", async () => {
    const res = await history("ORD-1001");
    expect(res.status).toBe(200);
    expect(res.body.data.total).toBe(2);
    expect(res.body.data.events).toEqual([
      {
        id: expect.any(Number),
        orderId: "ORD-1001",
        type: "STATUS_CHANGED",
        from: "Pending",
        to: "In Progress",
        actor: "manager@demo",
        at: "2026-12-14T07:55:00.000Z",
      },
      {
        id: expect.any(Number),
        orderId: "ORD-1001",
        type: "CREATED",
        from: null,
        to: "Pending",
        actor: "planner@demo",
        at: "2026-12-10T08:40:00.000Z",
      },
    ]);
  });

  it("puts a new change on top, carrying the token's email as actor", async () => {
    await patch("ORD-1001", { status: "Completed" });
    const res = await history("ORD-1001");
    expect(res.body.data.total).toBe(3);
    expect(res.body.data.events[0]).toMatchObject({
      type: "STATUS_CHANGED",
      from: "In Progress",
      to: "Completed",
      actor: EMAIL,
    });
    expect(res.body.data.events[0].at).toMatch(/^\d{4}-\d{2}-\d{2}T[\d:.]+Z$/);
  });

  it("returns 404, not 500, for an id with a malformed percent-escape", async () => {
    const res = await history("%E0%A4%A");
    expect(res.status).toBe(404);
    expect(res.body.info).toBe("Order not found.");
    expect(logged.filter((l) => l.includes("ERROR"))).toEqual([]);
  });

  it("returns 404 for an unknown or malformed id", async () => {
    for (const id of ["ORD-9999", "abc", "1001", "ORD-99999999999999999999"]) {
      const res = await history(id);
      expect(res.status).toBe(404);
      expect(res.body.info).toBe("Order not found.");
    }
  });
});
