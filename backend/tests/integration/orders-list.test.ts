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

let db: TestDb;
let app: Express;
let token: string;

beforeAll(async () => {
  db = await createTestDb();
  app = createApp({
    pool: db.pool,
    clock: () => NOW,
    jwtSecret: "test-secret",
    frontendOrigin: "http://localhost:5173",
    scorer: new RuleBasedScorer(),
  });
});

beforeEach(async () => {
  await db.reset();
  const hash = await bcrypt.hash(PASSWORD, 4);
  await db.pool.query(`INSERT INTO users (email, password_hash, role) VALUES ($1, $2, 'manager')`, [EMAIL, hash]);
  const res = await request(app).post("/api/auth/login").send({ email: EMAIL, password: PASSWORD });
  token = res.body.data.token;
});

afterAll(async () => {
  await db.close();
});

const get = (query = "") => request(app).get(`/api/orders${query}`).set("Authorization", `Bearer ${token}`);
const ids = (res: request.Response): string[] => res.body.data.items.map((i: { id: string }) => i.id);
const orders = (...n: number[]) => n.map((x) => `ORD-${x}`);

describe("GET /api/orders", () => {
  it("requires a token", async () => {
    const res = await request(app).get("/api/orders");
    expect(res.status).toBe(401);
    expect(res.body.data).toBeNull();
  });

  it("defaults to priority order with Completed last, plus counts and the item shape", async () => {
    const res = await get();
    expect(res.status).toBe(200);
    expect(res.body.code).toBe(200);
    expect(res.body.guid).toBe(res.headers["x-request-id"]);
    expect(ids(res)).toEqual(orders(1002, 1004, 1006, 1001, 1003, 1005));
    const { data } = res.body;
    expect(data.page).toBe(1);
    expect(data.pageSize).toBe(20);
    expect(data.total).toBe(6);
    expect(data.counts).toEqual({ all: 6, Pending: 3, "In Progress": 2, Completed: 1 });

    expect(data.items[0]).toEqual({
      id: "ORD-1002",
      product: "Steel brackets (M8)",
      quantity: 500,
      status: "Pending",
      dueDate: "2026-12-17",
      priorityScore: 90,
      priorityLevel: "High",
      overdue: false,
      daysUntilDue: 1,
      priorityBreakdown: { dueDate: 74, quantity: 16 },
      priorityReason: "Due tomorrow, 500 units.",
    });
    expect(data.items[1]).toMatchObject({ id: "ORD-1004", overdue: true, daysUntilDue: -2 });
    expect(data.items[5]).toEqual({
      id: "ORD-1005",
      product: "Brass fitting 1/2 in",
      quantity: 800,
      status: "Completed",
      dueDate: "2026-12-12",
      priorityScore: null,
      priorityLevel: null,
      overdue: false,
      daysUntilDue: -4,
      priorityBreakdown: null,
      priorityReason: null,
    });
  });

  it("status=open&sort=priority&pageSize=3 returns the top three open orders", async () => {
    const res = await get("?status=open&sort=priority&pageSize=3");
    expect(ids(res)).toEqual(orders(1002, 1004, 1006));
    expect(res.body.data.total).toBe(5);
  });

  it("pages across the open/completed boundary", async () => {
    expect(ids(await get("?pageSize=2&page=2"))).toEqual(orders(1006, 1001));
    expect(ids(await get("?pageSize=5&page=2"))).toEqual(orders(1005));
    expect(ids(await get("?pageSize=3&page=2"))).toEqual(orders(1001, 1003, 1005));
  });

  it("reverses the whole priority sequence", async () => {
    expect(ids(await get("?dir=reverse"))).toEqual(orders(1005, 1003, 1001, 1006, 1004, 1002));
    expect(ids(await get("?dir=reverse&pageSize=2&page=2"))).toEqual(orders(1001, 1006));
    expect(ids(await get("?dir=reverse&status=open"))).toEqual(orders(1003, 1001, 1006, 1004, 1002));
  });

  it("sorts by due date and by newest, and reverses each", async () => {
    expect(ids(await get("?sort=due"))).toEqual(orders(1005, 1004, 1002, 1006, 1001, 1003));
    expect(ids(await get("?sort=due&dir=reverse"))).toEqual(orders(1003, 1001, 1006, 1002, 1004, 1005));
    expect(ids(await get("?sort=newest"))).toEqual(orders(1006, 1003, 1002, 1001, 1004, 1005));
    expect(ids(await get("?sort=newest&dir=reverse"))).toEqual(orders(1005, 1004, 1001, 1002, 1003, 1006));
    expect(ids(await get("?sort=due&pageSize=2&page=2"))).toEqual(orders(1002, 1006));
  });

  it("sorts by order id, product, quantity and status, and reverses each", async () => {
    expect(ids(await get("?sort=id"))).toEqual(orders(1001, 1002, 1003, 1004, 1005, 1006));
    expect(ids(await get("?sort=id&dir=reverse"))).toEqual(orders(1006, 1005, 1004, 1003, 1002, 1001));
    expect(ids(await get("?sort=product"))).toEqual(orders(1003, 1005, 1004, 1006, 1001, 1002));
    expect(ids(await get("?sort=product&dir=reverse"))).toEqual(orders(1002, 1001, 1006, 1004, 1005, 1003));
    expect(ids(await get("?sort=quantity"))).toEqual(orders(1003, 1005, 1002, 1001, 1006, 1004));
    expect(ids(await get("?sort=quantity&dir=reverse"))).toEqual(orders(1004, 1006, 1001, 1002, 1005, 1003));
    expect(ids(await get("?sort=status"))).toEqual(orders(1002, 1003, 1006, 1001, 1004, 1005));
    expect(ids(await get("?sort=status&dir=reverse"))).toEqual(orders(1005, 1004, 1001, 1006, 1003, 1002));
  });

  it("pages and filters the new sorts, with the due-date range", async () => {
    expect(ids(await get("?sort=quantity&pageSize=2&page=2"))).toEqual(orders(1002, 1001));
    expect(ids(await get("?sort=product&status=Pending"))).toEqual(orders(1003, 1006, 1002));
    expect(ids(await get("?sort=quantity&dueFrom=2026-12-14&dueTo=2026-12-22"))).toEqual(orders(1002, 1001, 1006, 1004));
  });

  it("filters by status and by search text", async () => {
    expect(ids(await get("?status=Completed"))).toEqual(orders(1005));
    expect(ids(await get("?status=Completed&sort=due"))).toEqual(orders(1005));
    expect(ids(await get("?status=Pending"))).toEqual(orders(1002, 1006, 1003));
    expect(ids(await get("?status=In%20Progress"))).toEqual(orders(1004, 1001));
    expect(ids(await get("?q=hinge"))).toEqual(orders(1003));
    expect(ids(await get("?q=ORD-1004"))).toEqual(orders(1004));
    const res = await get("?q=hinge");
    expect(res.body.data.total).toBe(1);
  });

  it("counts ignore status and q", async () => {
    const res = await get("?status=Completed&q=hinge");
    expect(res.body.data.items).toEqual([]);
    expect(res.body.data.total).toBe(0);
    expect(res.body.data.counts).toEqual({ all: 6, Pending: 3, "In Progress": 2, Completed: 1 });
  });

  it("returns 200 with empty items and the real total past the last page", async () => {
    for (const q of ["?page=9&pageSize=2", "?page=9&pageSize=2&sort=due"]) {
      const res = await get(q);
      expect(res.status).toBe(200);
      expect(res.body.data.items).toEqual([]);
      expect(res.body.data.total).toBe(6);
      expect(res.body.data.page).toBe(9);
    }
  });

  it("returns a 400 envelope for invalid queries", async () => {
    const big = await get("?pageSize=101");
    expect(big.status).toBe(400);
    expect(big.body.code).toBe(400);
    expect(big.body.info).toBe("Use a whole number from 1 to 100.");
    expect(big.body.data).toBeNull();
    const bad = await get("?status=Nope");
    expect(bad.status).toBe(400);
    expect(bad.body.info).toBe("Use Pending, In Progress, Completed or open.");
    expect((await get("?page=0")).status).toBe(400);
    expect((await get("?sort=size")).status).toBe(400);
  });

  describe("due-date range", () => {
    // Seed due dates: 1005 12-12 (Completed), 1004 12-14, 1002 12-17, 1006 12-18, 1001 12-22, 1003 12-30.
    it("keeps orders due from the From date to the To date, both ends included", async () => {
      expect(ids(await get("?dueFrom=2026-12-17&dueTo=2026-12-22&sort=due"))).toEqual(orders(1002, 1006, 1001));
      expect(ids(await get("?dueFrom=2026-12-17&dueTo=2026-12-17"))).toEqual(orders(1002));
    });

    it("accepts a From date alone or a To date alone", async () => {
      expect(ids(await get("?dueFrom=2026-12-22&sort=due"))).toEqual(orders(1001, 1003));
      expect(ids(await get("?dueTo=2026-12-14&sort=due"))).toEqual(orders(1005, 1004));
    });

    it("works with priority sort, including the Completed orders that follow the open ones", async () => {
      expect(ids(await get("?dueFrom=2026-12-12&dueTo=2026-12-18"))).toEqual(orders(1002, 1004, 1006, 1005));
      const reversed = await get("?dueFrom=2026-12-12&dueTo=2026-12-18&dir=reverse");
      expect(ids(reversed)).toEqual(orders(1005, 1006, 1004, 1002));
      expect(reversed.body.data.total).toBe(4);
    });

    it("works together with status, search, sort and paging", async () => {
      expect(ids(await get("?dueFrom=2026-12-14&dueTo=2026-12-22&status=Pending&sort=due"))).toEqual(orders(1002, 1006));
      expect(ids(await get("?dueFrom=2026-12-14&dueTo=2026-12-22&status=Completed"))).toEqual([]);
      expect(ids(await get("?dueFrom=2026-12-12&dueTo=2026-12-18&status=Completed"))).toEqual(orders(1005));
      expect(ids(await get("?dueFrom=2026-12-14&dueTo=2026-12-22&q=ORD-1001"))).toEqual(orders(1001));
      expect(ids(await get("?dueFrom=2026-12-14&dueTo=2026-12-22&q=hinge"))).toEqual([]);
      const page2 = await get("?dueFrom=2026-12-12&dueTo=2026-12-22&sort=due&pageSize=2&page=2");
      expect(ids(page2)).toEqual(orders(1002, 1006));
      expect(page2.body.data.total).toBe(5);
      expect(ids(await get("?dueFrom=2026-12-12&dueTo=2026-12-22&pageSize=3&page=2"))).toEqual(orders(1001, 1005));
    });

    it("leaves the status counts alone, as it does for status and search", async () => {
      const res = await get("?dueFrom=2026-12-29");
      expect(ids(res)).toEqual(orders(1003));
      expect(res.body.data.counts).toEqual({ all: 6, Pending: 3, "In Progress": 2, Completed: 1 });
    });

    it("treats an empty From or To as not set", async () => {
      expect((await get("?dueFrom=&dueTo=")).body.data.total).toBe(6);
    });

    it("answers a From date after the To date with a clear 400, not a list", async () => {
      const res = await get("?dueFrom=2026-12-20&dueTo=2026-12-10");
      expect(res.status).toBe(400);
      expect(res.body.info).toBe("The From date must be on or before the To date.");
      expect(res.body.data).toBeNull();
    });

    it("rejects dates that are not real calendar dates", async () => {
      for (const q of ["?dueFrom=2026-02-30", "?dueTo=soon", "?dueFrom=17/12/2026"]) {
        const res = await get(q);
        expect(res.status).toBe(400);
        expect(res.body.info).toBe("Use a real date written as YYYY-MM-DD.");
      }
    });
  });
});
