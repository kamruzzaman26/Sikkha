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

test("timeout fetch rejects with a TimeoutError when its timeout expires", async () => {
  let observedSignal;
  const fetcher = createTimeoutFetch((_input, init) => {
    observedSignal = init.signal;
    return new Promise((_resolve, reject) => {
      init.signal.addEventListener("abort", () => reject(init.signal.reason), { once: true });
    });
  }, 15);
  const keepAlive = setTimeout(() => {}, 100);
  try {
    await assert.rejects(fetcher("https://example.test"), (error) => {
      assert.equal(error.name, "TimeoutError");
      assert.ok(error instanceof DOMException);
      return true;
    });
  } finally {
    clearTimeout(keepAlive);
  }
  assert.equal(observedSignal.aborted, true);
});

test("timeout fetch preserves a caller AbortError separately from its timeout", async () => {
  const caller = new AbortController();
  const fetcher = createTimeoutFetch((_input, init) => new Promise((_resolve, reject) => {
    init.signal.addEventListener("abort", () => reject(init.signal.reason), { once: true });
  }), 1000);
  const request = fetcher("https://example.test", { signal: caller.signal });
  caller.abort(new DOMException("Caller cancelled", "AbortError"));
  await assert.rejects(request, (error) => {
    assert.equal(error.name, "AbortError");
    assert.ok(error instanceof DOMException);
    return true;
  });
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

import ts from "typescript";

function extractRuntimeFunction(source, name) {
  const markers = ["export async function ", "async function ", "export function ", "function "];
  const matches = markers.map((marker) => source.indexOf(marker + name)).filter((index) => index >= 0);
  const start = matches.length ? Math.min(...matches) : -1;
  assert.notEqual(start, -1);
  const open = source.indexOf("{", start);
  let depth = 0, quote = "", escaped = false;
  for (let i = open; i < source.length; i++) {
    const c = source[i];
    if (quote) {
      if (escaped) escaped = false;
      else if (c === "\\") escaped = true;
      else if (c === quote) quote = "";
      continue;
    }
    if (c === "'" || c === '"' || c === "`") { quote = c; continue; }
    if (c === "{") depth++;
      if (c === "}" && --depth === 0) return source.slice(start, i + 1).replace(/^export\s+/, "");
  }
  throw new Error("Unclosed function " + name);
}

function runtimeFunction(source, name, deps) {
  const js = ts.transpileModule(extractRuntimeFunction(source, name), {
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.None },
  }).outputText;
  const keys = Object.keys(deps);
  return new Function(...keys, js + "\nreturn " + name + ";")(...keys.map((key) => deps[key]));
}

function mockQuery(result, rejection) {
  const query = {
    select() { return this; }, eq() { return this; }, is() { return this; },
    not() { return this; }, in() { return this; }, order() { return this; },
    limit() { return this; },
    then(resolve, reject) {
      return (rejection ? Promise.reject(rejection) : Promise.resolve(result)).then(resolve, reject);
    },
  };
  return query;
}

async function withCapturedErrors(callback) {
  const calls = [], original = console.error;
  console.error = (...args) => calls.push(args);
  try { return { value: await callback(), calls }; }
  finally { console.error = original; }
}

test("runtime mocks: getPublishedBookCategories handles taxonomy, fallback and thrown failures", async () => {
  const source = await read("../catalog.ts");
  const taxonomy = runtimeFunction(source, "getTaxonomyBookCategoryNames", {
    logSupabaseError: (context, error) => console.error(context, { code: error.code, message: error.message }),
    rootCategoryCounts: () => [],
  });
  const make = (client, taxonomyFn = taxonomy) => runtimeFunction(source, "getPublishedBookCategories", {
    createSupabasePublicServerClient: client,
    getTaxonomyBookCategoryNames: taxonomyFn,
    logSupabaseError: (context, error) => console.error(context, { code: error.code, message: error.message }),
  });
  const taxonomyError = make(() => ({ from: (table) => mockQuery(
    table === "categories" ? { data: null, error: { code: "42501", message: "denied" } } : { data: [], error: null }
  ) }));
  const a = await withCapturedErrors(() => taxonomyError());
  assert.deepEqual(a.value, []);
  assert.ok(a.calls.some(([context]) => context.includes("taxonomy categories")));
  const fallbackError = make(() => ({ from: () => mockQuery({ data: null, error: { code: "57014", message: "timeout" } }) }), async () => []);
  const b = await withCapturedErrors(() => fallbackError());
  assert.deepEqual(b.value, []);
  assert.ok(b.calls.some(([context]) => context.includes("fallback query")));
  const rejected = make(() => { throw new Error("client unavailable"); }, async () => []);
  const c = await withCapturedErrors(() => rejected());
  assert.deepEqual(c.value, []);
  assert.ok(c.calls.some(([context]) => context.includes("loader failed")));
});

test("runtime mocks: getActiveAffiliateLinkMap handles query errors and client rejection", async () => {
  const source = await read("./affiliate-links.ts");
  const make = (client) => runtimeFunction(source, "getActiveAffiliateLinkMap", {
    createSupabasePublicServerClient: client,
    logSupabaseError: (context, error) => console.error(context, { code: error.code, message: error.message }),
    isValidExternalAffiliateUrl: () => true,
  });
  const a = await withCapturedErrors(() => make(() => ({ from: () => mockQuery({ data: null, error: { code: "42501", message: "denied" } }) }))(["book"]));
  assert.deepEqual(a.value, {});
  assert.ok(a.calls.some(([context]) => context.includes("query failed")));
  const b = await withCapturedErrors(() => make(() => { throw new Error("client unavailable"); })(["book"]));
  assert.deepEqual(b.value, {});
  assert.ok(b.calls.some(([context]) => context.includes("loader failed")));
});

test("runtime mocks: getBookFacets logs each query error and rejection then returns empty facets", async () => {
  const source = await read("../catalog.ts");
  const empty = { authors: [], publishers: [], languages: [], brands: [], tags: [], collections: [] };
  for (const failed of ["brands", "tags", "collections", "products"]) {
    const fn = runtimeFunction(source, "getBookFacets", {
      createSupabasePublicServerClient: () => ({ from: (table) => mockQuery(
        table === failed ? { data: null, error: { code: "42501", message: "denied" } } : { data: [], error: null }
      ) }),
      logSupabaseError: (context, error) => console.error(context, { code: error.code, message: error.message }),
    });
    const result = await withCapturedErrors(() => fn());
    assert.deepEqual(result.value, empty);
    assert.ok(result.calls.length > 0, failed + " query error logged");
  }
  const rejected = runtimeFunction(source, "getBookFacets", {
    createSupabasePublicServerClient: () => ({ from: () => mockQuery(null, new Error("timeout")) }),
    logSupabaseError: (context, error) => console.error(context, { message: error.message }),
  });
  const result = await withCapturedErrors(() => rejected());
  assert.deepEqual(result.value, empty);
  assert.ok(result.calls.length > 0);
});

test("runtime mocks: getHomepageListings logs query error and rejection", async () => {
  const source = await read("../merchandising.ts");
  const make = (client, calls) => runtimeFunction(source, "getHomepageListings", {
    createSupabasePublicServerClient: client,
    logSupabaseError: (context, error) => calls.push([context, error]),
    collectionSelect: "id, name, slug, description, cover_image_url, kind, rule",
    listSelect: "id, title, slug, description, cover_image_url",
  });
  const queryCalls = [];
  const a = await make(() => ({ from: (table) => mockQuery(
    table === "collections" ? { data: null, error: { code: "42501", message: "denied" } } : { data: [], error: null }
  ) }), queryCalls)();
  assert.deepEqual(a, []);
  assert.ok(queryCalls.some(([context]) => String(context).toLowerCase().includes("collections query failed")), JSON.stringify(queryCalls));
  const rejectionCalls = [];
  const b = await make(() => { throw new Error("timeout"); }, rejectionCalls)();
  assert.deepEqual(b, []);
  assert.ok(rejectionCalls.some(([context]) => String(context).toLowerCase().includes("loader failed")), JSON.stringify(rejectionCalls));
});

test("runtime logger emits only context, code/status and message", async () => {
  const source = await read("./error-logging.ts");
  const fn = runtimeFunction(source, "logSupabaseError", {});
  const result = await withCapturedErrors(() => fn("safe context", {
    code: "42501", status: 401, message: "denied", secret: "DO_NOT_LOG", key: "DO_NOT_LOG",
    response: { headers: { authorization: "DO_NOT_LOG" }, body: "DO_NOT_LOG" },
  }));
  assert.deepEqual(result.calls, [["safe context", { code: "42501", status: 401, message: "denied" }]]);
  assert.doesNotMatch(JSON.stringify(result.calls), /DO_NOT_LOG|authorization/);
});
