/**
 * Vercel serverless entry. vercel.json rewrites every path to this function.
 *
 * The app is built once per cold start from environment variables (DATABASE_URL, JWT_SECRET,
 * FRONTEND_ORIGIN), using the same config loader and app factory as src/server.ts. The default
 * export is the Express app, which Vercel calls as a request handler.
 */
import { createApp } from "../src/app";
import { loadConfig } from "../src/config";
import { createPool, sslFor } from "../src/db/pool";
import { RuleBasedScorer } from "../src/domain/priority";

const config = loadConfig();

// Each warm instance keeps its own small pool. DATABASE_URL must be Supabase's pooler string
// (transaction mode, port 6543), which shares real connections between instances.
const pool = createPool(config.databaseUrl, { max: 3, ssl: sslFor(config.databaseUrl) });

const app = createApp({
  pool,
  clock: () => new Date(),
  jwtSecret: config.jwtSecret,
  frontendOrigin: config.frontendOrigin,
  scorer: new RuleBasedScorer(),
});

export default app;
