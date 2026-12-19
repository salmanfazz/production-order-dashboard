import { createClient } from "./client";

/**
 * The one shared API client. The token and the sign-out handler are supplied by main.ts through
 * `bindApiClient` so this module does not import the auth store or the router (which import it).
 */
type Hooks = { getToken: () => string | null; onUnauthorized: () => void };

let hooks: Hooks = { getToken: () => null, onUnauthorized: () => {} };

export function bindApiClient(next: Hooks): void {
  hooks = next;
}

export const api = createClient({
  baseUrl: import.meta.env.VITE_API_URL ?? "http://localhost:3000",
  getToken: () => hooks.getToken(),
  onUnauthorized: () => hooks.onUnauthorized(),
});
