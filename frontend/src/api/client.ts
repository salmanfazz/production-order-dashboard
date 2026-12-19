import { newRequestId } from "./requestId";
import type { Envelope } from "./types";

export class ApiError extends Error {
  code: number;
  /** The request id of the failed call (X-Request-Id), for matching it to the server log. */
  guid: string | undefined;

  constructor(code: number, message: string, guid?: string) {
    super(message);
    this.name = "ApiError";
    this.code = code;
    this.guid = guid;
  }
}

export interface ClientOptions {
  baseUrl: string;
  getToken: () => string | null;
  onUnauthorized: () => void;
}

export type QueryParams = Record<string, string | number | undefined>;

export interface ApiClient {
  get<T>(path: string, params?: QueryParams): Promise<T>;
  post<T>(path: string, body: unknown): Promise<T>;
  patch<T>(path: string, body: unknown): Promise<T>;
}

const NETWORK_MESSAGE = "Could not reach the server.";
const UNEXPECTED_MESSAGE = "Unexpected response from the server.";

function buildQuery(params: QueryParams | undefined): string {
  if (!params) return "";
  const parts: string[] = [];
  for (const [key, value] of Object.entries(params)) {
    if (value === undefined) continue;
    parts.push(`${encodeURIComponent(key)}=${encodeURIComponent(String(value))}`);
  }
  return parts.length > 0 ? `?${parts.join("&")}` : "";
}

const MAX_GUID_LENGTH = 128;

/**
 * True for a well-formed response envelope: a short guid string, a numeric code, an info string
 * and a `data` field. The code is compared with the HTTP status separately, in `request`.
 */
function isEnvelope(value: unknown): value is Envelope<unknown> {
  if (typeof value !== "object" || value === null) return false;
  const v = value as Record<string, unknown>;
  return (
    typeof v.guid === "string" &&
    v.guid.length > 0 &&
    v.guid.length <= MAX_GUID_LENGTH &&
    typeof v.code === "number" &&
    typeof v.info === "string" &&
    "data" in v
  );
}

export function createClient(options: ClientOptions): ApiClient {
  const base = options.baseUrl.replace(/\/+$/, "");

  async function request<T>(method: string, path: string, params?: QueryParams, body?: unknown): Promise<T> {
    const requestId = newRequestId();
    const headers: Record<string, string> = { Accept: "application/json", "X-Request-Id": requestId };
    const token = options.getToken();
    if (token) headers.Authorization = `Bearer ${token}`;
    const init: RequestInit = { method, headers };
    if (body !== undefined) {
      headers["Content-Type"] = "application/json";
      init.body = JSON.stringify(body);
    }

    let res: Response;
    try {
      res = await fetch(`${base}${path}${buildQuery(params)}`, init);
    } catch {
      // No response, so the id we sent is the only one there is to quote.
      throw new ApiError(0, NETWORK_MESSAGE, requestId);
    }

    let parsed: unknown;
    try {
      parsed = await res.json();
    } catch {
      parsed = undefined;
    }
    // The API always sets the envelope code to the HTTP status; a body that disagrees did not
    // come from the API (a proxy's error page, for example) and is not trusted.
    const envelope = isEnvelope(parsed) && parsed.code === res.status ? parsed : undefined;
    // The envelope guid, else the response header, else the id this request was sent with.
    const guid = envelope?.guid ?? res.headers.get("X-Request-Id") ?? requestId;

    if (res.status === 401) {
      options.onUnauthorized();
      throw new ApiError(401, envelope?.info || UNEXPECTED_MESSAGE, guid);
    }
    if (!envelope) throw new ApiError(res.status, UNEXPECTED_MESSAGE, guid);
    if (!res.ok) throw new ApiError(res.status, envelope.info || UNEXPECTED_MESSAGE, guid);
    return envelope.data as T;
  }

  return {
    get: (path, params) => request("GET", path, params),
    post: (path, body) => request("POST", path, undefined, body),
    patch: (path, body) => request("PATCH", path, undefined, body),
  };
}
