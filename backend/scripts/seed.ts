/**
 * Loads db/schema.sql and db/seed.sql into the database named by DATABASE_URL and adds the demo user.
 *
 * Meant for a fresh database. Re-running it is safe: the schema is created only if the
 * orders table is missing, the sample orders only if the table is empty, and the demo
 * user is upserted (its password hash is refreshed).
 *
 * Run with: npx tsx scripts/seed.ts
 */
import "dotenv/config";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import bcrypt from "bcryptjs";
import { createPool, sslFor } from "../src/db/pool";

const DEMO_EMAIL = "manager@example.com";
const DEMO_PASSWORD = "demo-password-123"; // demo-grade, published in the README
const DB_DIR = join(__dirname, "..", "db");

async function main(): Promise<void> {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL is not set");

  const pool = createPool(url, { ssl: sslFor(url) });
  try {
    const exists = await pool.query<{ t: string | null }>("SELECT to_regclass('orders') AS t");
    if (exists.rows[0]?.t === null) {
      await pool.query(readFileSync(join(DB_DIR, "schema.sql"), "utf8"));
      console.log("Created schema.");
    }

    const count = await pool.query<{ n: number }>("SELECT count(*)::int AS n FROM orders");
    if (count.rows[0]?.n === 0) {
      await pool.query(readFileSync(join(DB_DIR, "seed.sql"), "utf8"));
      console.log("Loaded sample orders.");
    }

    const hash = await bcrypt.hash(DEMO_PASSWORD, 10);
    await pool.query(
      `INSERT INTO users (email, password_hash, role) VALUES ($1, $2, 'manager')
       ON CONFLICT (email) DO UPDATE SET password_hash = EXCLUDED.password_hash`,
      [DEMO_EMAIL, hash],
    );
    console.log(`Demo user ${DEMO_EMAIL} is ready.`);
  } finally {
    await pool.end();
  }
}

main().catch((err: unknown) => {
  console.error(err instanceof Error ? err.message : err);
  process.exitCode = 1;
});
