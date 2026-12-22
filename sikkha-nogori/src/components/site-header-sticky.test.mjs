import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const root = new URL("../", import.meta.url);
const read = (path) => readFile(new URL(path, root), "utf8");

test("site header slot preserves sticky header and admin hiding", async () => {
  const css = await read("app/globals.css");
  const header = await read("components/site-header.tsx");

  assert.match(css, /\.site-header-slot\s*\{\s*display:\s*contents;\s*\}/);
  assert.match(css, /body:has\(\[data-admin-route\]\)\s*>\s*\.site-header-slot\s*,[\s\S]*?\{\s*display:\s*none\s*!important;\s*\}/);
  assert.match(header, /<header className="sticky top-0\b[^"]*">/);
});
