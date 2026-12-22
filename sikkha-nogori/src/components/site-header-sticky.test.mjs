import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const root = new URL("../", import.meta.url);
const read = (path) => readFile(new URL(path, root), "utf8");

test("site header slot preserves sticky header and admin hiding", async () => {
  const css = await read("app/globals.css");
  const header = await read("components/site-header.tsx");
  const search = await read("components/site-search.tsx");

  assert.match(css, /\.site-header-slot\s*\{\s*display:\s*contents;\s*\}/);
  assert.match(css, /body:has\(\[data-admin-route\]\)\s*>\s*\.site-header-slot\s*,[\s\S]*?\{\s*display:\s*none\s*!important;\s*\}/);
  assert.match(header, /<header className="sticky top-0\b[^"]*">/);

  assert.match(search, /rounded-full border-2 border-emerald-700 bg-white p-1/);
  assert.match(search, /focus-within:ring-2 focus-within:ring-emerald-200/);
  assert.match(search, /aria-label="Search"[^>]*>খুঁজুন<\\/button>/);
  assert.match(search, /placeholder="বই, লেখক বা কোর্স খুঁজুন"/);
  assert.doesNotMatch(search, /<svg/);
  assert.match(header, /<div className="mx-auto flex h-14[^"]*lg:hidden">[\\s\\S]*?href="\\/cart"[^>]*aria-label="কার্ট"[\\s\\S]*?<CartCount \\/>/);
  assert.match(header, /className="flex min-h-14[^"]*lg:hidden"[\\s\\S]*?href="\\/wishlist"/);
});
