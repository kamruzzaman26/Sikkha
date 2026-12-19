import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const root = new URL("../", import.meta.url);
const read = (path) => readFile(new URL(path, root), "utf8");

test("header monogram is decorative and brand lockup has readable spacing", async () => {
  const header = await read("components/site-header.tsx");
  assert.ok(header.includes('aria-hidden="true" className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-[#006b4f]'));
  assert.ok(header.includes("items-center gap-3 rounded-xl p-1"));
});

test("helpline tel href is sanitized and its anchor encloses only its label", async () => {
  const header = await read("components/site-header.tsx");
  assert.ok(header.includes('topBar.helpline.replace(/[^+\\d]/g, "")'));
  assert.ok(header.includes("হেল্পলাইন: {topBar.helpline}</a>"));
});

test("homepage book tiers exclude deal and arrival slugs from the remaining grid", async () => {
  const home = await read("components/home-content.tsx");
  assert.match(home, /const dealSlugs = new Set\(deals\.map\(\(book\) => book\.slug\)\)/);
  assert.match(home, /books\.filter\(\(book\) => !dealSlugs\.has\(book\.slug\)\)\.slice\(0, 12\)/);
  assert.match(home, /!dealSlugs\.has\(book\.slug\) && !arrivalSlugs\.has\(book\.slug\)/);
});

test("homepage hero settings only add markup when either field has content", async () => {
  const home = await read("components/home-content.tsx");
  assert.match(home, /hero_title\?: string; hero_text\?: string/);
  assert.match(home, /typeof config\.hero_title === "string" \? config\.hero_title\.trim\(\) : ""/);
  assert.match(home, /typeof config\.hero_text === "string" \? config\.hero_text\.trim\(\) : ""/);
  assert.match(home, /\{\(heroTitle \|\| heroText\) && \(\s*<section[\s\S]*?<\/section>\s*\)\}/);
  assert.match(home, /<h1[^>]*>\{heroTitle\}<\/h1>/);
  assert.match(home, /<p[^>]*>\{heroText\}<\/p>/);
  assert.doesNotMatch(home, /dangerouslySetInnerHTML/);
});

test("curated product ids are excluded from the separate featured products rail", async () => {
  const home = await read("components/home-content.tsx");
  const merch = await read("components/home-merchandising.tsx");
  assert.match(home, /products\.filter\(\(product\) => !merchandisingProductIds\.has\(product\.id\)\)/);
  assert.match(merch, /const seen = new Set<string>\(\)/);
  assert.match(merch, /if \(seen\.has\(product\.id\)\) return false/);
});
