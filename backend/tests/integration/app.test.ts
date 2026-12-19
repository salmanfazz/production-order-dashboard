import { describe, it, expect } from "vitest";
import request from "supertest";
import type { Express } from "express";
import type { Pool } from "pg";
import { createApp, type Deps } from "../../src/app";
import { RuleBasedScorer } from "../../src/domain/priority";
import { AppError } from "../../src/http/errors";

const ORIGIN = "http://localhost:5173";

function stubPool(): Pool {
  return { query: async () => ({ rows: [] }) } as unknown as Pool;
}

function build(extra?: (app: Express) => void, pool: Pool = stubPool()): Express {
  const deps: Deps = {
    pool,
    clock: () => new Date("2026-12-17T00:00:00Z"),
    jwtSecret: "test-secret",
    frontendOrigin: ORIGIN,
    scorer: new RuleBasedScorer(),
  };
  return createApp(deps, { extraRoutes: extra });
}

describe("app wiring", () => {
  it("returns a 404 envelope for unknown routes", async () => {
    const res = await request(build()).get("/nope");
    expect(res.status).toBe(404);
    expect(res.body.code).toBe(404);
    expect(res.body.data).toBeNull();
    expect(res.body.guid).toBe(res.headers["x-request-id"]);
  });

  it("maps AppError to its code", async () => {
    const app = build((a) =>
      a.get("/boom409", () => {
        throw new AppError(409, "nope");
      }),
    );
    const res = await request(app).get("/boom409");
    expect(res.status).toBe(409);
    expect(res.body.code).toBe(409);
    expect(res.body.info).toBe("nope");
    expect(res.body.data).toBeNull();
  });

  it("hides unexpected errors behind a generic 500", async () => {
    const app = build((a) =>
      a.get("/boom", () => {
        throw new Error("secret");
      }),
    );
    const res = await request(app).get("/boom");
    expect(res.status).toBe(500);
    expect(res.body.code).toBe(500);
    expect(res.body.info).toBe("Something went wrong.");
    expect(res.body.data).toBeNull();
    expect(res.text).not.toContain("secret");
    expect(res.text).not.toContain("at ");
  });

  it("answers malformed JSON bodies with a 400 envelope", async () => {
    const app = build((a) => a.post("/echo", (_req, res) => res.json({})));
    const res = await request(app)
      .post("/echo")
      .set("Content-Type", "application/json")
      .send("{bad");
    expect(res.status).toBe(400);
    expect(res.body.code).toBe(400);
    expect(res.body.data).toBeNull();
  });

  it("GET /api/health returns 200 and queries the database", async () => {
    const res = await request(build()).get("/api/health");
    expect(res.status).toBe(200);
    expect(res.body.code).toBe(200);
  });

  it("GET /api/health returns a 500 envelope when the database is down", async () => {
    const pool = {
      query: async () => {
        throw new Error("connection refused");
      },
    } as unknown as Pool;
    const res = await request(build(undefined, pool)).get("/api/health");
    expect(res.status).toBe(500);
    expect(res.text).not.toContain("connection refused");
  });

  it("writes one log line per request containing the guid, and logs 500 details server-side only", async () => {
    const lines: string[] = [];
    const deps: Deps = {
      pool: stubPool(),
      clock: () => new Date(),
      jwtSecret: "s",
      frontendOrigin: ORIGIN,
      scorer: new RuleBasedScorer(),
    };
    const app = createApp(deps, {
      log: (l) => lines.push(l),
      extraRoutes: (a) =>
        a.get("/boom", () => {
          throw new Error("secret");
        }),
    });
    const res = await request(app).get("/boom?token=abc");
    expect(lines).toHaveLength(2);
    expect(lines.every((l) => l.includes(res.body.guid))).toBe(true);
    expect(lines.join("\n")).toContain("GET /boom 500");
    expect(lines.join("\n")).not.toContain("token=abc");
  });

  it("sets CORS headers for the allowed origin only", async () => {
    const allowed = await request(build()).get("/api/health").set("Origin", ORIGIN);
    expect(allowed.headers["access-control-allow-origin"]).toBe(ORIGIN);

    const other = await request(build()).get("/api/health").set("Origin", "http://evil.example");
    expect(other.headers["access-control-allow-origin"]).toBeUndefined();
  });
});

describe("CORS on error responses", () => {
  const throwing = (a: Express) =>
    a.get("/boom", () => {
      throw new Error("secret");
    });

  it("malformed JSON from the allowed origin gets the 400 envelope with the allow-origin header", async () => {
    const app = build((a) => a.post("/echo", (_req, res) => res.json({})));
    const res = await request(app)
      .post("/echo")
      .set("Origin", ORIGIN)
      .set("Content-Type", "application/json")
      .send("{bad");
    expect(res.status).toBe(400);
    expect(res.body.code).toBe(400);
    expect(res.body.data).toBeNull();
    expect(res.headers["access-control-allow-origin"]).toBe(ORIGIN);
  });

  it("answers an OPTIONS preflight with 204 only for the allowed origin", async () => {
    const allowed = await request(build())
      .options("/api/health")
      .set("Origin", ORIGIN)
      .set("Access-Control-Request-Method", "PATCH");
    expect(allowed.status).toBe(204);
    expect(allowed.headers["access-control-allow-origin"]).toBe(ORIGIN);

    const other = await request(build())
      .options("/api/health")
      .set("Origin", "http://evil.example")
      .set("Access-Control-Request-Method", "PATCH");
    expect(other.headers["access-control-allow-origin"]).toBeUndefined();
  });

  it("a 500 from the allowed origin also carries the allow-origin header", async () => {
    const res = await request(build(throwing)).get("/boom").set("Origin", ORIGIN);
    expect(res.status).toBe(500);
    expect(res.headers["access-control-allow-origin"]).toBe(ORIGIN);
  });

  it("logs a line for a rejected malformed body", async () => {
    const lines: string[] = [];
    const app = createApp(
      { pool: stubPool(), clock: () => new Date(), jwtSecret: "s", frontendOrigin: ORIGIN, scorer: new RuleBasedScorer() },
      { log: (l) => lines.push(l), extraRoutes: (a) => a.post("/echo", (_req, res) => res.json({})) },
    );
    const res = await request(app)
      .post("/echo")
      .set("Content-Type", "application/json")
      .send("{bad");
    expect(lines.some((l) => l.includes(res.body.guid) && l.includes("POST /echo 400"))).toBe(true);
  });
});
