import type { Envelope } from "./types";

export class ApiError extends Error {
  code: number;

  constructor(code: number, message: string) {
    super(message);
    this.name = "ApiError";
    this.code = code;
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

function isEnvelope(value: unknown): value is Envelope<unknown> {
  return typeof value === "object" && value !== null && "data" in value && "info" in value;
}

export function createClient(options: ClientOptions): ApiClient {
  const base = options.baseUrl.replace(/\/+$/, "");

  async function request<T>(method: string, path: string, params?: QueryParams, body?: unknown): Promise<T> {
    const headers: Record<string, string> = { Accept: "application/json" };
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
      throw new ApiError(0, NETWORK_MESSAGE);
    }

    let parsed: unknown;
    try {
      parsed = await res.json();
    } catch {
      parsed = undefined;
    }
    const envelope = isEnvelope(parsed) ? parsed : undefined;

    if (res.status === 401) {
      options.onUnauthorized();
      throw new ApiError(401, envelope?.info || UNEXPECTED_MESSAGE);
    }
    if (!envelope) throw new ApiError(res.status, UNEXPECTED_MESSAGE);
    if (!res.ok) throw new ApiError(res.status, envelope.info || UNEXPECTED_MESSAGE);
    return envelope.data as T;
  }

  return {
    get: (path, params) => request("GET", path, params),
    post: (path, body) => request("POST", path, undefined, body),
    patch: (path, body) => request("PATCH", path, undefined, body),
  };
}
