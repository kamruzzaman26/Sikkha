import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { createTimeoutFetch } from "./fetch-with-timeout.mjs";

const here = new URL("./", import.meta.url);
const read = (path) => readFile(new URL(path, here), "utf8");

test("public Supabase client configures an 8000ms timeout and timeout fetch preserves caller init", async () => {
  const server = await read("server.ts");
  assert.match(server, /global:\s*\{\s*fetch:\s*createTimeoutFetch\(fetch,\s*8000\)/);
  const caller = new AbortController();
  let observedSignal;
  const fetcher = createTimeoutFetch((_input, init) => {
    observedSignal = init.signal;
    return new Promise((_resolve, reject) => {
      init.signal.addEventListener("abort", () => reject(init.signal.reason), { once: true });
    });
  }, 1000);
  const request = fetcher("https://example.test", { signal: caller.signal });
  assert.ok(observedSignal);
  assert.notEqual(observedSignal, caller.signal);
  caller.abort(new Error("caller cancelled"));
  await assert.rejects(request, /caller cancelled/);
  assert.equal(observedSignal.aborted, true);
});

test("timeout fetch aborts a request when its timeout expires", async () => {
  let observedSignal;
  const fetcher = createTimeoutFetch((_input, init) => {
    observedSignal = init.signal;
    return new Promise((_resolve, reject) => {
      init.signal.addEventListener("abort", () => reject(init.signal.reason), { once: true });
    });
  }, 15);
  const keepAlive = setTimeout(() => {}, 100);
  try {
    await assert.rejects(fetcher("https://example.test"), /timeout|timed out/i);
  } finally {
    clearTimeout(keepAlive);
  }
  assert.equal(observedSignal.aborted, true);
});

test("book category and affiliate map loaders log failures and return safe fallbacks", async () => {
  const catalog = await read("../catalog.ts");
  const affiliate = await read("./affiliate-links.ts");
  const categories = catalog.slice(
    catalog.indexOf("export async function getPublishedBookCategories"),
    catalog.indexOf("export async function getPublishedWishlistProducts"),
  );
  const linkMap = affiliate.slice(affiliate.indexOf("export async function getActiveAffiliateLinkMap"));
  assert.match(categories, /logSupabaseError\(/);
  assert.match(categories, /catch \(error\)/);
  assert.match(categories, /return \[\];/);
  assert.match(linkMap, /logSupabaseError\(/);
  assert.match(linkMap, /catch \(error\)/);
  assert.match(linkMap, /return \{\};/);
});

test("book facets and homepage listings log query and thrown errors before safe fallback", async () => {
  const catalog = await read("../catalog.ts");
  const merchandising = await read("../merchandising.ts");
  const facets = catalog.slice(
    catalog.indexOf("export async function getBookFacets"),
    catalog.indexOf("async function getProductCategoryProductIds"),
  );
  const listings = merchandising.slice(merchandising.indexOf("export async function getHomepageListings"));
  assert.match(facets, /brandRows\.error/);
  assert.match(facets, /tagRows\.error/);
  assert.match(facets, /collectionRows\.error/);
  assert.match(facets, /logSupabaseError\(/);
  assert.match(facets, /catch \(error\)/);
  assert.match(facets, /return empty;/);
  assert.match(listings, /collections\.error/);
  assert.match(listings, /lists\.error/);
  assert.match(listings, /logSupabaseError\(/);
  assert.match(listings, /catch \(error\)/);
  assert.match(listings, /return \[\];/);
});

test("homepage category read is parallel while affiliate lookup waits for resolved books", async () => {
  const home = await read("../../components/home-content.tsx");
  const firstAll = home.slice(home.indexOf("const [books, products"));
  const allEnd = firstAll.indexOf("]);");
  const firstPromiseAll = firstAll.slice(0, allEnd);
  assert.match(firstPromiseAll, /getPublishedBookCategories\(\)/);
  assert.doesNotMatch(firstPromiseAll, /getActiveAffiliateLinkMap/);
  const homeStart = home.indexOf("const [books, products");
  assert.ok(home.indexOf("getActiveAffiliateLinkMap(", homeStart) > homeStart);
  assert.match(home, /books\.filter\(\(book\) => book\.commerceMode === "affiliate"\)/);
  assert.match(home, /getPublishedBookCategories\(\)\.catch/);
  assert.match(home, /getActiveAffiliateLinkMap\([\s\S]*?\.catch/);
});

test("Suspense fallback includes Bengali status text and non-empty skeleton markup", async () => {
  const page = await read("../../app/page.tsx");
  const fallback = page.slice(page.indexOf("fallback="), page.indexOf("<HomeContent"));
  assert.ok(fallback.includes("লোড হচ্ছে..."));
  assert.ok(fallback.includes('role="status"'));
  assert.ok(fallback.includes('aria-live="polite"'));
  assert.match(fallback, /h-40 rounded-2xl/);
  assert.match(fallback, /grid-cols-2/);
  assert.doesNotMatch(fallback, /fallback=\{<div className="min-h-screen animate-pulse bg/);
});

test("homepage loader catch blocks report errors while retaining safe defaults", async () => {
  const home = await read("../../components/home-content.tsx");
  for (const label of [
    "Homepage settings loader failed.",
    "Homepage category tiles loader failed.",
    "Homepage books loader failed.",
    "Homepage products loader failed.",
  ]) {
    assert.ok(home.includes(label), label);
  }
  assert.match(home, /Homepage listings caller failed\./);
  assert.match(home, /Homepage book categories caller failed\./);
});
