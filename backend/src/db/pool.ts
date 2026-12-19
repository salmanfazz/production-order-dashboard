import { X509Certificate } from "node:crypto";
import { readFileSync } from "node:fs";
import { Pool, types, type PoolConfig } from "pg";

const DATE_OID = 1082; // date
const TIMESTAMPTZ_OID = 1184; // timestamp with time zone

/**
 * Type parsing for the whole app: a `date` column reaches the code as the plain
 * "YYYY-MM-DD" string (no timezone shift), and a timestamptz as an ISO 8601 UTC string.
 */
const typeParsers = {
  getTypeParser(oid: number, format?: "text" | "binary") {
    if (oid === DATE_OID) return (value: string) => value;
    if (oid === TIMESTAMPTZ_OID) {
      const parse = types.getTypeParser(oid, "text") as (value: string) => Date;
      return (value: string) => parse(value).toISOString();
    }
    return types.getTypeParser(oid, format as "text");
  },
};

/** A connection that fails to open gives up after this long, so /api/health answers instead of hanging. */
const CONNECTION_TIMEOUT_MS = 5_000;
/** An idle connection is closed after this long, before a pooler or a frozen serverless instance drops it. */
const IDLE_TIMEOUT_MS = 20_000;

export function createPool(url: string, extra: Partial<PoolConfig> = {}): Pool {
  const pool = new Pool({
    connectionString: url,
    types: typeParsers,
    connectionTimeoutMillis: CONNECTION_TIMEOUT_MS,
    idleTimeoutMillis: IDLE_TIMEOUT_MS,
    ...extra,
  });
  // An idle client whose connection drops (the Supabase pooler does this routinely) makes the pool emit
  // "error". With no listener Node would treat it as an uncaught exception and stop the process.
  // Log the error code only: the message could carry connection details.
  pool.on("error", (err: (Error & { code?: string }) | undefined) => {
    console.error(`Database pool error on an idle connection (${err?.code ?? err?.name}).`);
  });
  return pool;
}

const LOCAL_HOSTS = new Set(["localhost", "127.0.0.1", "[::1]"]);

function isLocalHost(url: string): boolean {
  try {
    return LOCAL_HOSTS.has(new URL(url).hostname.toLowerCase());
  } catch {
    return false; // an unparseable string is treated as a remote host, so TLS stays on
  }
}

/**
 * DATABASE_CA is either PEM text (real line breaks, or one line with literal \n sequences) or the path of a PEM file.
 * The first certificate is parsed here, so a malformed value stops the app at start-up with a fixed message
 * (never the value) instead of failing later as an opaque error on the first query.
 */
function readCa(value: string): string {
  try {
    const pem = value.startsWith("-----BEGIN") ? value.replace(/\\n/g, "\n") : readFileSync(value, "utf8");
    new X509Certificate(pem);
    return pem;
  } catch {
    throw new Error("DATABASE_CA must be PEM text or the path of a readable PEM file");
  }
}

/**
 * TLS setting for a connection string.
 * - A local database (localhost, 127.0.0.1, [::1]) has no TLS.
 * - Any other host gets an encrypted connection. If DATABASE_CA is set (the host's CA certificate, as PEM
 *   text or a file path), the server certificate is verified against it.
 * - If DATABASE_CA is not set, the connection is encrypted but the certificate is NOT verified
 *   (rejectUnauthorized: false), because the pooler's certificate may not chain to Node's default trust
 *   store. Someone who can sit on the network path could then impersonate the database.
 * Adding sslmode to the connection string overrides this setting.
 */
export function sslFor(url: string, env: NodeJS.ProcessEnv = process.env): PoolConfig["ssl"] {
  if (isLocalHost(url)) return false;
  const ca = env.DATABASE_CA?.trim();
  if (ca) return { ca: readCa(ca), rejectUnauthorized: true };
  return { rejectUnauthorized: false };
}
