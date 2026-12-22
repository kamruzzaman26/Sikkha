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
  assert.ok(search.includes('aria-label="Search"'));
  assert.ok(search.includes('>খুঁজুন</button>'));
  assert.ok(search.includes('placeholder="বই, লেখক বা কোর্স খুঁজুন"'));
  assert.doesNotMatch(search, /<svg/);
  assert.ok(header.includes('className="mx-auto flex h-14 max-w-7xl min-w-0 items-center gap-1 px-2 sm:px-4 lg:hidden"'));
  assert.ok(header.includes('href="/cart" aria-label="কার্ট"'));
  assert.ok(header.includes('<Icon name="cart" /><CartCount />'));
  assert.ok(header.includes('className="flex min-h-14 items-center justify-between gap-2 border-b border-emerald-100 bg-white px-3 lg:hidden"'));
  assert.ok(header.includes('href="/wishlist" aria-label="Wishlist"'));
  assert.ok(header.includes('sticky top-0 z-30'));
  assert.ok(header.includes('hidden bg-amber-100 px-4 py-2 text-center text-[13px] font-semibold text-amber-950 lg:block'));
});
