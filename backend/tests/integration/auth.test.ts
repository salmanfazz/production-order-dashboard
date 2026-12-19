import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import request from "supertest";
import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import type { Express } from "express";
import { createApp } from "../../src/app";
import { RuleBasedScorer } from "../../src/domain/priority";
import { createTestDb, type TestDb } from "../helpers/testDb";

const NOW = new Date("2026-12-17T00:00:00Z");
const SECRET = "test-secret";
const EMAIL = "manager@example.com";
const PASSWORD = "demo-password-123";
const NOT_SIGNED_IN = "Please sign in.";

let db: TestDb;
let app: Express;

beforeAll(async () => {
  db = await createTestDb();
  app = createApp({
    pool: db.pool,
    clock: () => NOW,
    jwtSecret: SECRET,
    frontendOrigin: "http://localhost:5173",
    scorer: new RuleBasedScorer(),
  });
});

beforeEach(async () => {
  await db.reset();
  // Cost 4 keeps the tests fast.
  const hash = await bcrypt.hash(PASSWORD, 4);
  await db.pool.query(`INSERT INTO users (email, password_hash, role) VALUES ($1, $2, 'manager')`, [
    EMAIL,
    hash,
  ]);
});

afterAll(async () => {
  await db.close();
});

function expectUnauthorized(res: request.Response, info: string) {
  expect(res.status).toBe(401);
  expect(res.body.code).toBe(401);
  expect(res.body.info).toBe(info);
  expect(res.body.data).toBeNull();
  expect(res.body.guid).toBe(res.headers["x-request-id"]);
}

describe("POST /api/auth/login", () => {
  it("returns a token valid for 8 hours from the injected clock", async () => {
    const res = await request(app).post("/api/auth/login").send({ email: EMAIL, password: PASSWORD });
    expect(res.status).toBe(200);
    expect(res.body.code).toBe(200);
    expect(res.body.data.user).toEqual({ email: EMAIL, role: "manager" });
    expect(res.body.data.expiresAt).toBe("2026-12-17T08:00:00.000Z");

    const claims = jwt.verify(res.body.data.token, SECRET, {
      algorithms: ["HS256"],
      clockTimestamp: NOW.getTime() / 1000,
    }) as jwt.JwtPayload;
    expect(claims.sub).toBe(EMAIL);
    expect(claims.role).toBe("manager");
    expect(claims.iat).toBe(NOW.getTime() / 1000);
    expect(claims.exp).toBe(NOW.getTime() / 1000 + 8 * 3600);
  });

  it("matches the email case-insensitively and returns the stored email", async () => {
    const res = await request(app).post("/api/auth/login").send({ email: "  Manager@Example.COM ", password: PASSWORD });
    expect(res.status).toBe(200);
    expect(res.body.data.user.email).toBe(EMAIL);
  });

  it("returns the same 401 for a wrong password and an unknown email", async () => {
    const wrongPassword = await request(app).post("/api/auth/login").send({ email: EMAIL, password: "nope" });
    const unknownEmail = await request(app)
      .post("/api/auth/login")
      .send({ email: "ghost@example.com", password: PASSWORD });
    expectUnauthorized(wrongPassword, "Invalid email or password.");
    expectUnauthorized(unknownEmail, "Invalid email or password.");
  });

  it("returns 400 with the validation message for a missing password", async () => {
    const res = await request(app).post("/api/auth/login").send({ email: EMAIL });
    expect(res.status).toBe(400);
    expect(res.body.info).toBe("Enter your password.");
    expect(res.body.data).toBeNull();
  });

  it("returns 400 for an invalid email and for no body", async () => {
    const bad = await request(app).post("/api/auth/login").send({ email: "not-an-email", password: "x" });
    expect(bad.status).toBe(400);
    expect(bad.body.info).toBe("Enter a valid email address.");
    const none = await request(app).post("/api/auth/login");
    expect(none.status).toBe(400);
  });
});

describe("requireAuth on /api/orders", () => {
  const claims = { role: "manager" };
  const sign = (secret: string, iat: number, exp: number, algorithm: jwt.Algorithm = "HS256") =>
    jwt.sign({ ...claims, sub: EMAIL, iat, exp }, secret, { algorithm });
  const nowSec = NOW.getTime() / 1000;

  it("rejects a missing Authorization header", async () => {
    expectUnauthorized(await request(app).get("/api/orders"), NOT_SIGNED_IN);
  });

  it("rejects a non-Bearer scheme and a garbage token", async () => {
    expectUnauthorized(
      await request(app).get("/api/orders").set("Authorization", "Basic abc"),
      NOT_SIGNED_IN,
    );
    expectUnauthorized(
      await request(app).get("/api/orders").set("Authorization", "Bearer garbage"),
      NOT_SIGNED_IN,
    );
  });

  it("rejects a token signed with another secret", async () => {
    const token = sign("other-secret", nowSec, nowSec + 3600);
    expectUnauthorized(
      await request(app).get("/api/orders").set("Authorization", `Bearer ${token}`),
      NOT_SIGNED_IN,
    );
  });

  it("rejects a token the injected clock considers expired", async () => {
    const token = sign(SECRET, nowSec - 9 * 3600, nowSec - 3600);
    expectUnauthorized(
      await request(app).get("/api/orders").set("Authorization", `Bearer ${token}`),
      NOT_SIGNED_IN,
    );
  });

  it("rejects a token that has no exp claim, even with the right secret and HS256", async () => {
    const token = jwt.sign({ ...claims, sub: EMAIL, iat: nowSec }, SECRET, { algorithm: "HS256" });
    expectUnauthorized(
      await request(app).get("/api/orders").set("Authorization", `Bearer ${token}`),
      NOT_SIGNED_IN,
    );
  });

  it("rejects a token signed with HS384 and the right secret (the HS256 pin)", async () => {
    const token = sign(SECRET, nowSec, nowSec + 3600, "HS384");
    expectUnauthorized(
      await request(app).get("/api/orders").set("Authorization", `Bearer ${token}`),
      NOT_SIGNED_IN,
    );
  });

  it("accepts a correctly signed HS256 token with exp (control for the two tests above)", async () => {
    const token = sign(SECRET, nowSec, nowSec + 3600);
    const res = await request(app).get("/api/orders/no/such/route").set("Authorization", `Bearer ${token}`);
    expect(res.status).toBe(404);
  });

  it("rejects an unsigned (alg none) token", async () => {
    const token = jwt.sign({ sub: EMAIL, role: "manager" }, "", { algorithm: "none" });
    expectUnauthorized(
      await request(app).get("/api/orders").set("Authorization", `Bearer ${token}`),
      NOT_SIGNED_IN,
    );
  });

  it("lets a token from login through (a path no route handles reaches the 404 handler, not a 401)", async () => {
    const login = await request(app).post("/api/auth/login").send({ email: EMAIL, password: PASSWORD });
    const res = await request(app)
      .get("/api/orders/no/such/route")
      .set("Authorization", `Bearer ${login.body.data.token}`);
    expect(res.status).toBe(404);
  });
});
