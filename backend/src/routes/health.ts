import { Router } from "express";
import type { Pool } from "pg";
import { ok } from "../http/envelope";

export function healthRouter(pool: Pool): Router {
  const router = Router();
  router.get("/health", async (_req, res) => {
    await pool.query("select 1");
    ok(res, { status: "ok" }, "OK");
  });
  return router;
}
