import { describe, it, expect } from "vitest";
import express from "express";
import request from "supertest";
import { ok, fail } from "../../src/http/envelope";
import { acceptRequestId, requestId } from "../../src/http/middleware";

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

describe("request id", () => {
  const CLIENT_ID = "3f2b8c1e-5d4a-4e7b-9a60-1c2d3e4f5a6b";

  it("echoes a valid client X-Request-Id in the header and the envelope guid", async () => {
    const ok200 = await request(makeApp()).get("/ok").set("X-Request-Id", CLIENT_ID);
    expect(ok200.headers["x-request-id"]).toBe(CLIENT_ID);
    expect(ok200.body.guid).toBe(CLIENT_ID);

    const failed = await request(makeApp()).get("/fail").set("X-Request-Id", CLIENT_ID);
    expect(failed.headers["x-request-id"]).toBe(CLIENT_ID);
    expect(failed.body.guid).toBe(CLIENT_ID);
  });

  it("generates a new guid when the header is absent", async () => {
    const res = await request(makeApp()).get("/ok");
    expect(res.body.guid).toMatch(UUID);
    expect(res.headers["x-request-id"]).toBe(res.body.guid);
  });

  it("replaces an invalid client id with a new guid", async () => {
    const bad = "not-a-guid <script>";
    const res = await request(makeApp()).get("/ok").set("X-Request-Id", bad);
    expect(res.body.guid).toMatch(UUID);
    expect(res.body.guid).not.toBe(bad);
    expect(res.headers["x-request-id"]).toBe(res.body.guid);
  });

  it("gives each request without an id its own guid", async () => {
    const app = makeApp();
    const a = await request(app).get("/ok");
    const b = await request(app).get("/ok");
    expect(a.body.guid).not.toBe(b.body.guid);
  });
});

describe("acceptRequestId", () => {
  it("accepts a UUID in either case and returns it unchanged", () => {
    expect(acceptRequestId("3f2b8c1e-5d4a-4e7b-9a60-1c2d3e4f5a6b")).toBe("3f2b8c1e-5d4a-4e7b-9a60-1c2d3e4f5a6b");
    expect(acceptRequestId("3F2B8C1E-5D4A-4E7B-9A60-1C2D3E4F5A6B")).toBe("3F2B8C1E-5D4A-4E7B-9A60-1C2D3E4F5A6B");
  });

  it.each([
    ["undefined", undefined],
    ["empty", ""],
    ["too short", "3f2b8c1e-5d4a-4e7b-9a60-1c2d3e4f5a6"],
    ["too long", "3f2b8c1e-5d4a-4e7b-9a60-1c2d3e4f5a6bb"],
    ["valid id plus junk", "3f2b8c1e-5d4a-4e7b-9a60-1c2d3e4f5a6b junk"],
    ["valid id then a newline", "3f2b8c1e-5d4a-4e7b-9a60-1c2d3e4f5a6b\n"],
    ["CRLF line injection", "x\r\nFAKE LOG LINE"],
    ["tab", "\t"],
    ["several ids joined by a comma", "3f2b8c1e-5d4a-4e7b-9a60-1c2d3e4f5a6b, 3f2b8c1e-5d4a-4e7b-9a60-1c2d3e4f5a6b"],
    ["non-hex characters", "zzzzzzzz-zzzz-zzzz-zzzz-zzzzzzzzzzzz"],
  ])("rejects %s", (_name, value) => {
    expect(acceptRequestId(value)).toBeUndefined();
  });
});
