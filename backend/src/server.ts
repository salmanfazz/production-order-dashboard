import "dotenv/config";
import { createApp } from "./app";
import { loadConfig } from "./config";
import { createPool, sslFor } from "./db/pool";
import { RuleBasedScorer } from "./domain/priority";

const config = loadConfig();
const pool = createPool(config.databaseUrl, { ssl: sslFor(config.databaseUrl) });

const app = createApp({
  pool,
  clock: () => new Date(),
  jwtSecret: config.jwtSecret,
  frontendOrigin: config.frontendOrigin,
  scorer: new RuleBasedScorer(),
});

app.listen(config.port, () => {
  console.log(`API listening on port ${config.port}`);
});
