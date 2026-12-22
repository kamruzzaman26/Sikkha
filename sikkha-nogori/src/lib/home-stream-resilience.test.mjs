import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import { createTimeoutFetch } from "./supabase/timeout-fetch.mjs";

const root = new URL("../", import.meta.url);
const read = (path) => readFile(new URL(path, root), "utf8");

test("timeout fetch aborts a stalled request", async () => {
  const stalled = (_input, init) =>
    new Promise((_resolve, reject) => {
      init.signal.addEventListener("abort", () => reject(init.signal.reason));
    });
  const wrapped = createTimeoutFetch(20, stalled);
  // AbortSignal.timeout timers are unref'd, so keep the event loop alive while waiting.
  const keepAlive = setTimeout(() => {}, 2000);
  try {
    await assert.rejects(wrapped("https://example.test"), (error) => error.name === "TimeoutError");
  } finally {
    clearTimeout(keepAlive);
  }
});

test("timeout fetch keeps a caller abort and passes the response through", async () => {
  const caller = new AbortController();
  let seen;
  const ok = async (_input, init) => {
    seen = init;
    return "ok";
  };
  const wrapped = createTimeoutFetch(1000, ok);
  assert.equal(await wrapped("https://example.test", { method: "GET", signal: caller.signal }), "ok");
  assert.equal(seen.method, "GET");
  caller.abort();
  assert.equal(seen.signal.aborted, true);
});

test("only the public server client uses the timeout fetch", async () => {
  const server = await read("lib/supabase/server.ts");
  assert.match(server, /global: \{ fetch: createTimeoutFetch\(PUBLIC_SERVER_FETCH_TIMEOUT_MS\) \}/);
  assert.match(server, /PUBLIC_SERVER_FETCH_TIMEOUT_MS = 8000/);
  assert.equal(server.split("createTimeoutFetch(").length - 1, 1);
  const publicClient = server.slice(server.indexOf("export function createSupabasePublicServerClient"));
  assert.ok(publicClient.includes("createTimeoutFetch"));
  assert.ok(!server.slice(0, server.indexOf("export function createSupabasePublicServerClient")).includes("global: {"));
});

test("homepage loads categories in the first Promise.all and affiliate links after it", async () => {
  const home = await read("components/home-content.tsx");
  const promiseAll = home.indexOf("await Promise.all([\n    loadBooks()");
  const categories = home.indexOf("getPublishedBookCategories()", promiseAll);
  const closing = home.indexOf("]);", promiseAll);
  assert.ok(promiseAll > -1 && categories > promiseAll && categories < closing);
  assert.equal(home.split("await getPublishedBookCategories()").length - 1, 0);
  assert.ok(home.indexOf("await getActiveAffiliateLinkMap(") > closing);
});

test("category and affiliate loaders catch failures and fall back safely", async () => {
  const catalog = await read("lib/catalog.ts");
  assert.match(catalog, /try \{\s*return await loadPublishedBookCategories\(\);\s*\} catch \(error\) \{\s*console\.error\([^)]*error\);\s*return \[\];/);
  const affiliate = await read("lib/supabase/affiliate-links.ts");
  const fn = affiliate.slice(affiliate.indexOf("export async function getActiveAffiliateLinkMap"));
  assert.match(fn, /try \{/);
  assert.match(fn, /catch \(error\) \{\s*console\.error\([^)]*error\);\s*return \{\};/);
});

test("catalog runs stock flags and review stats in parallel", async () => {
  const catalog = await read("lib/catalog.ts");
  assert.match(catalog, /await Promise\.all\(\[withStockFlags\(products\), withReviewStats\(products\)\]\)/);
  assert.equal(catalog.split("withStockAndReviewStats(").length - 1, 3);
});

test("homepage Suspense fallback is a readable Bengali loading skeleton", async () => {
  const page = await read("app/page.tsx");
  assert.ok(page.includes("লোড হচ্ছে..."));
  assert.ok(page.includes("fallback={<HomeLoadingSkeleton />}"));
  assert.ok(!page.includes("min-h-screen animate-pulse"));
  assert.ok(!page.includes("animate-pulse"));
});
