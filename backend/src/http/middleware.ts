import { randomUUID } from "node:crypto";
import cors from "cors";
import type { ErrorRequestHandler, Request, RequestHandler } from "express";
import { fail } from "./envelope";
import { AppError } from "./errors";

export type LogFn = (line: string) => void;

/** Silent under test so test output stays clean. */
export const defaultLog: LogFn =
  process.env.NODE_ENV === "test" ? () => undefined : (line) => console.log(line);

const REQUEST_ID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Returns the client's X-Request-Id only when it is a plain UUID. Anything else (wrong length,
 * extra characters, control characters, several comma-joined values) is rejected whole rather
 * than cleaned, so client-chosen text never reaches the log.
 */
export function acceptRequestId(raw: string | undefined): string | undefined {
  return raw !== undefined && REQUEST_ID_PATTERN.test(raw) ? raw : undefined;
}

/** Keeps the client's request id when it is valid, so one id follows a call from browser to log. */
export const requestId: RequestHandler = (req, res, next) => {
  const guid = acceptRequestId(req.get("x-request-id")) ?? randomUUID();
  res.locals.guid = guid;
  res.setHeader("X-Request-Id", guid);
  next();
};

export function corsAllowList(frontendOrigin: string): RequestHandler {
  const allowed = frontendOrigin
    .split(",")
    .map((o) => o.trim().replace(/\/$/, ""))
    .filter(Boolean);
  return cors({
    origin: (origin, callback) => {
      // No Origin header (curl, server-to-server) needs no CORS headers.
      callback(null, origin !== undefined && allowed.includes(origin));
    },
    methods: ["GET", "POST", "PATCH", "OPTIONS"],
    allowedHeaders: ["Content-Type", "Authorization", "X-Request-Id"],
    exposedHeaders: ["X-Request-Id"],
    maxAge: 600,
  });
}

export function requestLogger(log: LogFn = defaultLog): RequestHandler {
  return (req, res, next) => {
    const started = Date.now();
    res.on("finish", () => {
      const path = req.originalUrl.split("?")[0];
      log(`${res.locals.guid} ${req.method} ${path} ${res.statusCode} ${Date.now() - started}ms`);
    });
    next();
  };
}

export const notFoundHandler: RequestHandler = (_req, res) => {
  fail(res, 404, "Route not found.");
};

function isBodyParserError(err: unknown): err is { type: string } {
  return (
    typeof err === "object" &&
    err !== null &&
    typeof (err as { type?: unknown }).type === "string" &&
    /^(entity\.|encoding\.|charset\.|request\.)/.test((err as { type: string }).type)
  );
}

export function errorHandler(log: LogFn = defaultLog): ErrorRequestHandler {
  // Express identifies error handlers by their four-argument signature.
  return (err: unknown, req: Request, res, _next) => {
    if (err instanceof AppError) {
      fail(res, err.code, err.message);
      return;
    }
    if (isBodyParserError(err)) {
      fail(res, 400, "Request body is not valid JSON.");
      return;
    }
    // Details go to the server log only, never to the client.
    log(`${res.locals.guid} ERROR ${req.method} ${req.originalUrl.split("?")[0]}: ${
      err instanceof Error ? err.message : String(err)
    }`);
    fail(res, 500, "Something went wrong.");
  };
}

/** Requires `Authorization: Bearer <jwt>`; sets `req.user`. Any failure is a 401 envelope. */
export function requireAuth(verify: (token: string) => { email: string; role: string }): RequestHandler {
  return (req, _res, next) => {
    const match = /^Bearer (\S+)$/.exec(req.get("authorization") ?? "");
    if (!match?.[1]) throw new AppError(401, "Please sign in.");
    req.user = verify(match[1]);
    next();
  };
}
