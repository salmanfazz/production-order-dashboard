export interface Config {
  databaseUrl: string;
  jwtSecret: string;
  frontendOrigin: string;
  port: number;
}

function required(env: NodeJS.ProcessEnv, name: string): string {
  const value = env[name];
  if (value === undefined || value.trim() === "") {
    throw new Error(`Missing required environment variable ${name}`);
  }
  return value.trim();
}

export function loadConfig(env: NodeJS.ProcessEnv = process.env): Config {
  const rawPort = env.PORT?.trim() || "3000";
  const port = Number(rawPort);
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new Error("PORT must be a whole number from 1 to 65535");
  }
  return {
    databaseUrl: required(env, "DATABASE_URL"),
    jwtSecret: required(env, "JWT_SECRET"),
    frontendOrigin: required(env, "FRONTEND_ORIGIN"),
    port,
  };
}

/** The only place the priority formula's weights live. */
export const SCORE = {
  dueWeight: 60,
  quantityWeight: 40,
  horizonDays: 14,
  quantityCap: 2000,
  high: 70,
  medium: 40,
} as const;
