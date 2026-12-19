import { vi } from "vitest";

export interface FakeReply {
  status: number;
  body?: unknown;
  /** Raw body text, used instead of `body` to simulate an unparseable response. */
  text?: string;
  /** Extra response headers, such as X-Request-Id. */
  headers?: Record<string, string>;
}

export function envelope(code: number, info: string, data: unknown = null) {
  return { guid: "00000000-0000-4000-8000-000000000000", code, info, data };
}

export function reply({ status, body, text, headers }: FakeReply): Response {
  const payload = text ?? JSON.stringify(body);
  return new Response(payload, { status, headers: { "Content-Type": "application/json", ...headers } });
}

/** Replaces global fetch with a mock that answers with the given replies in order. */
export function stubFetch(...replies: FakeReply[]) {
  const fn = vi.fn();
  for (const r of replies) fn.mockResolvedValueOnce(reply(r));
  vi.stubGlobal("fetch", fn);
  return fn;
}
