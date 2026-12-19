/**
 * A new id for one API request, sent as the X-Request-Id header so the server log, the response
 * envelope and the browser all carry the same value.
 *
 * `crypto.randomUUID` only exists in secure contexts (https or localhost), so a page served over
 * plain http falls back to `getRandomValues`, and then to Math.random. Every path returns a
 * lowercase v4 UUID, the shape the backend accepts; any other shape is replaced by the server
 * and the correlation would be lost without an error.
 */
export function newRequestId(): string {
  const c: Crypto | undefined = typeof globalThis.crypto === "undefined" ? undefined : globalThis.crypto;
  if (c && typeof c.randomUUID === "function") return c.randomUUID();

  const bytes = new Uint8Array(16);
  if (c && typeof c.getRandomValues === "function") {
    c.getRandomValues(bytes);
  } else {
    for (let i = 0; i < bytes.length; i++) bytes[i] = Math.floor(Math.random() * 256);
  }
  bytes[6] = (bytes[6]! & 0x0f) | 0x40; // version 4
  bytes[8] = (bytes[8]! & 0x3f) | 0x80; // RFC 4122 variant
  const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}
