import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const root = new URL("../", import.meta.url);
const read = (path) => readFile(new URL(path, root), "utf8");

test("header monogram is decorative and brand lockup has readable spacing", async () => {
  const header = await read("components/site-header.tsx");
  assert.match(header, /aria-hidden="true" className="flex size-10 shrink-0 items-center justify-center rounded-xl bg\[#006b4f\]/);
  assert.match(header, /items-center gap-3 rounded-xl p-1/);
});

test("helpline tel href is sanitized and its anchor encloses only its label", async () => {
  const header = await read("components/site-header.tsx");
  assert.match(header, /href=\{\`tel:\$\{topBar\.helpline\.replace\(\/\[\^\+\\d\]\/g, ""\)\}\`\}/);
  assert.match(header, /<a href=\{\`tel:[^>]+\}>হেল্পলাইন: \{topBar\.helpline\}<\/a>/);
});

test("homepage book tiers exclude deal and arrival slugs from the remaining grid", async () => {
  const home = await read("components/home-content.tsx");
  assert.match(home, /const dealSlugs = new Set\(deals\.map\(\(book\) => book\.slug\)\)/);
  assert.match(home, /books\.filter\(\(book\) => !dealSlugs\.has\(book\.slug\)\)\.slice\(0, 12\)/);
  assert.match(home, /!dealSlugs\.has\(book\.slug\) && !arrivalSlugs\.has\(book\.slug\)/);
});

test("curated product ids are excluded from the separate featured products rail", async () => {
  const home = await read("components/home-content.tsx");
  const merch = await read("components/home-merchandising.tsx");
  assert.match(home, /products\.filter\(\(product\) => !merchandisingProductIds\.has\(product\.id\)\)/);
  assert.match(merch, /const seen = new Set<string>\(\)/);
  assert.match(merch, /if \(seen\.has\(product\.id\)\) return false/);
});
