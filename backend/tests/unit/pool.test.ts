import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createPool, sslFor } from "../../src/db/pool";

// A throwaway, self-signed PUBLIC certificate made only for these tests (CN=pod-test-throwaway). No private key is kept.
const PEM = `-----BEGIN CERTIFICATE-----
MIICIDCCAcYCCQDnToCD+FyUTjAKBggqhkjOPQQDAjAdMRswGQYDVQQDDBJwb2Qt
dGVzdC10aHJvd2F3YXkwIBcNMjYxMjE3MDcwNTU2WhgPMjEyNjExMjMwNzA1NTZa
MB0xGzAZBgNVBAMMEnBvZC10ZXN0LXRocm93YXdheTCCAUswggEDBgcqhkjOPQIB
MIH3AgEBMCwGByqGSM49AQECIQD/////AAAAAQAAAAAAAAAAAAAAAP//////////
/////zBbBCD/////AAAAAQAAAAAAAAAAAAAAAP///////////////AQgWsY12Ko6
k+ez671VdpiGvGUdBrDMU7D2O848PifSYEsDFQDEnTYIhucEk2pmeOETnSa3gZ9+
kARBBGsX0fLhLEJH+Lzm5WOkQPJ3A32BLeszoPShOUXYmMKWT+NC4v4af5uO5+tK
fA+eFivOM1drMV7Oy7ZAaDe/UfUCIQD/////AAAAAP//////////vOb6racXnoTz
ucrC/GMlUQIBAQNCAAT02tr1Q+QMCQF6Dk+a2h1hFWZDiXAjjGyi2DBhiVWkATXu
wELCIeb/hjb30gwCMALV8HLs/cM7ekwZXX0ELzq4MAoGCCqGSM49BAMCA0gAMEUC
IQCSz6sZg2YAgdACt5aRpsUbRB6VbcFDbdooI9q99CjslAIgcYyo6bPY/RVwJhFH
Up1Df1GEqyva1YMg0s4sFM7T+/A=
-----END CERTIFICATE-----
`;
const POOLER = "postgresql://postgres.abc:pw@aws-0-eu.pooler.supabase.com:6543/postgres";

describe("sslFor", () => {
  it.each([
    "postgres://postgres:test@localhost:54329/pod",
    "postgres://postgres:test@127.0.0.1:5432/pod",
    "postgres://postgres:test@[::1]:5432/pod",
    "postgres://localhost:5432/pod",
    "postgres://u:p@localhost?x=1",
    "postgres://u:p@LOCALHOST:5432/pod",
    "postgresql://u:p@localhost/pod",
  ])("turns TLS off for a local database (%s)", (url) => {
    expect(sslFor(url, {})).toBe(false);
  });

  it("turns TLS on, without certificate verification, for a hosted pooler", () => {
    expect(sslFor(POOLER, {})).toEqual({ rejectUnauthorized: false });
  });

  it.each([
    "postgres://u:p@localhost.example.com:5432/pod",
    "postgres://u:p@db.internal:5432/pod",
    "not a url",
  ])("keeps TLS on for a host that is not local (%s)", (url) => {
    expect(sslFor(url, {})).toEqual({ rejectUnauthorized: false });
  });

  it("verifies the certificate with DATABASE_CA given as PEM text", () => {
    expect(sslFor(POOLER, { DATABASE_CA: PEM })).toEqual({ ca: PEM.trim(), rejectUnauthorized: true });
  });

  it("accepts PEM text with literal \\n sequences (one-line environment variables)", () => {
    const oneLine = PEM.trimEnd().replace(/\n/g, "\\n");
    expect(sslFor(POOLER, { DATABASE_CA: oneLine })).toEqual({ ca: PEM.trim(), rejectUnauthorized: true });
  });

  it("reads DATABASE_CA from a file path", () => {
    const dir = mkdtempSync(join(tmpdir(), "pod-ca-"));
    const file = join(dir, "ca.pem");
    writeFileSync(file, PEM);
    expect(sslFor(POOLER, { DATABASE_CA: file })).toEqual({ ca: PEM, rejectUnauthorized: true });
  });

  it("fails loudly when DATABASE_CA is neither PEM text nor a readable file", () => {
    expect(() => sslFor(POOLER, { DATABASE_CA: "/no/such/ca.pem" })).toThrow(/DATABASE_CA/);
  });

  it("rejects malformed PEM text at startup, with a fixed message that does not repeat the value", () => {
    const garbage = "-----BEGIN CERTIFICATE-----\nnot-a-certificate-secret-value\n-----END CERTIFICATE-----";
    let message = "";
    try {
      sslFor(POOLER, { DATABASE_CA: garbage });
    } catch (e) {
      message = (e as Error).message;
    }
    expect(message).toBe("DATABASE_CA must be PEM text or the path of a readable PEM file");
    expect(message).not.toContain("secret-value");
  });

  it("rejects a file that is not a certificate", () => {
    const dir = mkdtempSync(join(tmpdir(), "pod-ca-"));
    const file = join(dir, "bad.pem");
    writeFileSync(file, "this is not a certificate");
    expect(() => sslFor(POOLER, { DATABASE_CA: file })).toThrow(/DATABASE_CA must be PEM text/);
  });

  it("ignores DATABASE_CA for a local database and treats a blank value as unset", () => {
    expect(sslFor("postgres://u:p@localhost/pod", { DATABASE_CA: PEM })).toBe(false);
    expect(sslFor(POOLER, { DATABASE_CA: "  " })).toEqual({ rejectUnauthorized: false });
  });
});

describe("createPool", () => {
  const pools: Array<ReturnType<typeof createPool>> = [];
  const make = (extra = {}) => {
    const p = createPool("postgres://u:secret-pw@localhost:1/pod", extra);
    pools.push(p);
    return p;
  };
  afterEach(async () => {
    vi.restoreAllMocks();
    await Promise.all(pools.splice(0).map((p) => p.end()));
  });

  it("sets connection and idle timeouts by default", () => {
    const opts = (make() as unknown as { options: Record<string, unknown> }).options;
    expect(opts.connectionTimeoutMillis).toBe(5000);
    expect(opts.idleTimeoutMillis).toBe(20000);
  });

  it("lets the caller override the defaults and keeps other options such as max", () => {
    const opts = (make({ max: 10, connectionTimeoutMillis: 1234 }) as unknown as { options: Record<string, unknown> }).options;
    expect(opts.max).toBe(10);
    expect(opts.connectionTimeoutMillis).toBe(1234);
    expect(opts.idleTimeoutMillis).toBe(20000);
  });

  it("has an error listener, so a dropped idle connection does not crash the process", () => {
    const pool = make();
    const spy = vi.spyOn(console, "error").mockImplementation(() => undefined);
    expect(pool.listenerCount("error")).toBeGreaterThan(0);
    expect(() => pool.emit("error", Object.assign(new Error("Connection terminated unexpectedly"), { code: "57P01" }))).not.toThrow();
    expect(spy).toHaveBeenCalledTimes(1);
  });

  it("logs a short message with no connection string or password", () => {
    const pool = make();
    const spy = vi.spyOn(console, "error").mockImplementation(() => undefined);
    pool.emit("error", new Error("failed for postgres://u:secret-pw@localhost:1/pod"));
    const line = String(spy.mock.calls[0]?.[0]);
    expect(line).toMatch(/database pool/i);
    expect(line).not.toContain("secret-pw");
    expect(line).not.toContain("postgres://");
  });
});
