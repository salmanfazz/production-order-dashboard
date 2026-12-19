import { describe, it, expect } from "vitest";
import express from "express";
import request from "supertest";
import { ok, fail } from "../../src/http/envelope";
import { requestId } from "../../src/http/middleware";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

function makeApp() {
  const app = express();
  app.use(requestId);
  app.get("/ok", (_req, res) => ok(res, { a: 1 }, "fine"));
  app.get("/created", (_req, res) => ok(res, { a: 1 }, "made", 201));
  app.get("/fail", (_req, res) => fail(res, 409, "x"));
  return app;
}

describe("envelope", () => {
  it("ok() sends guid, code, info, data and mirrors guid in X-Request-Id", async () => {
    const res = await request(makeApp()).get("/ok");
    expect(res.status).toBe(200);
    expect(res.body.code).toBe(200);
    expect(res.body.info).toBe("fine");
    expect(res.body.data).toEqual({ a: 1 });
    expect(res.body.guid).toMatch(UUID);
    expect(res.headers["x-request-id"]).toBe(res.body.guid);
  });

  it("ok() honours an explicit status code", async () => {
    const res = await request(makeApp()).get("/created");
    expect(res.status).toBe(201);
    expect(res.body.code).toBe(201);
  });

  it("fail() sends data null and code equal to the HTTP status", async () => {
    const res = await request(makeApp()).get("/fail");
    expect(res.status).toBe(409);
    expect(res.body.code).toBe(409);
    expect(res.body.info).toBe("x");
    expect(res.body.data).toBeNull();
    expect(res.body.guid).toBe(res.headers["x-request-id"]);
  });
});
