import { randomUUID } from "node:crypto";
import type { Response } from "express";

export interface Envelope<T> {
  guid: string;
  code: number;
  info: string;
  data: T | null;
}

/** The request id set by the requestId middleware; also sent as X-Request-Id. */
export function guidOf(res: Response): string {
  let guid = res.locals.guid as string | undefined;
  if (!guid) {
    guid = randomUUID();
    res.locals.guid = guid;
    res.setHeader("X-Request-Id", guid);
  }
  return guid;
}

export function ok<T>(res: Response, data: T, info: string, code = 200): Response {
  const body: Envelope<T> = { guid: guidOf(res), code, info, data };
  return res.status(code).json(body);
}

export function fail(res: Response, code: number, info: string): Response {
  const body: Envelope<null> = { guid: guidOf(res), code, info, data: null };
  return res.status(code).json(body);
}
