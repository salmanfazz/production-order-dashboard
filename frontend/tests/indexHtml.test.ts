import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const html = readFileSync(join(__dirname, "..", "index.html"), "utf8");

describe("index.html", () => {
  it("declares its own inline icon, so the browser never asks for /favicon.ico", () => {
    // The hosting rewrite sends every unknown path to index.html, so a /favicon.ico request would be answered
    // with the app's HTML page (status 200, text/html) instead of an image.
    const icon = /<link\b[^>]*\brel="icon"[^>]*>/.exec(html)?.[0] ?? "";
    expect(icon).toContain('href="data:image/svg+xml,');
  });

  it("keeps the viewport tag that makes the page responsive on a phone", () => {
    expect(html).toContain('<meta name="viewport" content="width=device-width, initial-scale=1.0" />');
  });
});
