import { describe, it, expect } from "vitest";
import { loadConfig } from "../../src/config";

const base = {
  DATABASE_URL: "postgres://u:p@localhost:5432/db",
  JWT_SECRET: "s",
  FRONTEND_ORIGIN: "http://localhost:5173",
};

describe("loadConfig", () => {
  it("reads the environment and defaults PORT to 3000", () => {
    expect(loadConfig(base)).toEqual({
      databaseUrl: base.DATABASE_URL,
      jwtSecret: "s",
      frontendOrigin: base.FRONTEND_ORIGIN,
      port: 3000,
    });
  });

  it("uses PORT when given", () => {
    expect(loadConfig({ ...base, PORT: "8080" }).port).toBe(8080);
  });

  it("throws naming the missing variable", () => {
    expect(() => loadConfig({ ...base, JWT_SECRET: " " })).toThrow("JWT_SECRET");
    expect(() => loadConfig({ ...base, DATABASE_URL: undefined })).toThrow("DATABASE_URL");
  });

  it("rejects an invalid PORT", () => {
    expect(() => loadConfig({ ...base, PORT: "abc" })).toThrow("PORT");
  });
});
