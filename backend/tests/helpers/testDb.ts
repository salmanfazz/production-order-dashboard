import { randomBytes } from "node:crypto";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { Pool } from "pg";
import { createPool } from "../../src/db/pool";

const DB_DIR = join(__dirname, "..", "..", "db");
const schemaSql = readFileSync(join(DB_DIR, "schema.sql"), "utf8");
const seedSql = readFileSync(join(DB_DIR, "seed.sql"), "utf8");

export interface TestDb {
  pool: Pool;
  /** Empties the tables and reloads the seed (identity restarts, so the next order is 1007). */
  reset(): Promise<void>;
  /** Removes the throwaway schema and ends the pool. */
  close(): Promise<void>;
}

/**
 * Creates a uniquely named schema in TEST_DATABASE_URL, points every pool connection at it,
 * and loads schema.sql and seed.sql. Parallel test files therefore never share data.
 */
export async function createTestDb(): Promise<TestDb> {
  const url = process.env.TEST_DATABASE_URL;
  if (!url) throw new Error("TEST_DATABASE_URL is not set");

  const schema = `t_${randomBytes(8).toString("hex")}`;
  // The schema name is generated here (hex only), so it is safe to use as an identifier.
  const pool = createPool(url, { max: 10, options: `-c search_path=${schema}` });
  const dropSchema = () => pool.query(`DROP SCHEMA IF EXISTS ${schema} CASCADE`);

  await pool.query(`CREATE SCHEMA ${schema}`);
  try {
    await pool.query(schemaSql);
    await pool.query(seedSql);
  } catch (err) {
    await dropSchema().catch(() => undefined);
    await pool.end();
    throw err;
  }

  return {
    pool,
    async reset() {
      await pool.query("TRUNCATE order_events, orders, users RESTART IDENTITY CASCADE");
      await pool.query(seedSql);
    },
    async close() {
      try {
        await dropSchema();
      } finally {
        await pool.end();
      }
    },
  };
}
