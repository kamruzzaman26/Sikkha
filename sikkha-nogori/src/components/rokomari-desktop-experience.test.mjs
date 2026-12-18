import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const root = new URL("../", import.meta.url);
const read = (path) => readFile(new URL(path, root), "utf8");

test("desktop header exposes utility, search, cart, account and category navigation", async () => {
  const header = await read("components/site-header.tsx");
  assert.match(header, /Top utility links/);
  assert.ok(header.includes("অর্ডার ট্র্যাক করুন"));
  assert.ok(header.includes("অনলাইন কোর্স"));
  assert.ok(header.includes("সুপার স্টোর"));
  assert.ok(header.includes("<SiteSearch />"));
  assert.ok(header.includes('href="/cart"'));
  assert.ok(header.includes("<CartCount />"));
  assert.match(header, /aria-label="Category navigation" className="hidden[^"]*lg:block"/);
  for (const label of ["সকল ক্যাটাগরি", "বই", "ই-বুক", "ইলেকট্রনিক্স", "লেখক", "প্রকাশনী"]) {
    assert.ok(header.includes(label), "missing navigation label: " + label);
  }
});

test("desktop catalog sidebar uses only existing category, author, publisher and stock fields", async () => {
  const sidebar = await read("components/desktop-catalog-sidebar.tsx");
  const catalog = await read("lib/catalog.ts");
  assert.ok(sidebar.includes('name="instock"'));
  assert.ok(sidebar.includes('name="author"'));
  assert.ok(sidebar.includes('name="publisher"'));
  assert.ok(catalog.includes('.select("author, publisher")'));
  assert.ok(catalog.includes('request.in("author", authors.slice(0, 50))'));
  assert.ok(catalog.includes('request.in("publisher", publishers.slice(0, 50))'));
});

test("book and product listings render a desktop filter column and five-column grids", async () => {
  const books = await read("app/books/page.tsx");
  const products = await read("app/products/page.tsx");
  for (const page of [books, products]) {
    assert.ok(page.includes("lg:grid-cols-[260px_minmax(0,1fr)]"));
    assert.ok(page.includes("min-[380px]:grid-cols-3"));
    assert.ok(page.includes("md:grid-cols-4"));
    assert.ok(page.includes("lg:grid-cols-5"));
    assert.ok(page.includes("xl:grid-cols-6"));
    assert.ok(page.includes("grid-cols-2 gap-2"));
  }
});

test("book and product cards stay compact with portrait covers and no empty metadata rows", async () => {
  const bookCard = await read("components/book-card.tsx");
  const productCard = await read("components/catalog-product-card.tsx");
  const cover = await read("components/product-cover.tsx");
  for (const card of [bookCard, productCard]) {
    assert.ok(card.includes("aspect-[2/3]"));
    assert.ok(card.includes("p-1.5"));
    assert.ok(card.includes("h-8"));
    assert.ok(!card.includes("RatingStars"));
    assert.ok(!card.includes("StockLabel"));
    assert.ok(!card.includes("publisher"));
    assert.ok(!card.includes("list_price"));
  }
  assert.ok(cover.includes('referrerPolicy="no-referrer"'));
  assert.ok(productCard.includes("Buy on Rokomari"));
  assert.ok(!bookCard.includes("book.publisher"));
  assert.ok(!productCard.includes("product.publisher"));
  assert.ok(!bookCard.includes("Partner-listed price; may change"));
  assert.ok(!productCard.includes("Partner-listed price; may change"));
});

test("homepage surfaces popular authors and publishers from existing book facets", async () => {
  const home = await read("components/home-content.tsx");
  assert.ok(home.includes("getBookFacets()"));
  assert.ok(home.includes("Popular Authors"));
  assert.ok(home.includes("Popular Publishers"));
  assert.ok(home.includes('id="authors"'));
  assert.ok(home.includes('id="publishers"'));
});

test("Next.js 16 request-time homepage data stays behind connection and Suspense", async () => {
  const home = await read("components/home-content.tsx");
  const page = await read("app/page.tsx");
  const books = await read("app/books/page.tsx");
  const products = await read("app/products/page.tsx");
  assert.ok(home.includes("await connection()"));
  assert.ok(page.includes("<Suspense"));
  assert.ok(books.includes("<Suspense"));
  assert.ok(products.includes("<Suspense"));
});

test("book results defer catalog and best-seller queries until request time", async () => {
  const booksPage = await read("app/books/page.tsx");
  const bookResultsStart = booksPage.indexOf("async function BookResults");
  const bookResultsEnd = booksPage.indexOf("\nfunction ", bookResultsStart + 1);
  const bookResults = booksPage.slice(bookResultsStart, bookResultsEnd);
  assert.ok(booksPage.includes('import { connection } from "next/server"'));
  assert.ok(bookResults.includes("await connection()"));
  assert.ok(bookResults.indexOf("await connection()") < bookResults.indexOf("getPublishedBooks("));
  assert.ok(booksPage.includes("<BookResults searchParams={searchParams} />"));
  assert.ok(booksPage.includes("<Suspense"));
});


test("card rating rows are omitted until real review counts exist", async () => {
  const ratings = await read("components/rating-stars.tsx");
  assert.ok(ratings.includes("if (typeof count !== \"number\" || count <= 0) return null"));
});

test("homepage rails keep compact mobile widths and six-column desktop density", async () => {
  const home = await read("components/home-content.tsx");
  assert.ok(home.includes("w-[136px] min-w-[128px] max-w-[136px]"));
  assert.ok(home.includes("lg:grid-cols-5 lg:overflow-visible xl:grid-cols-6"));
  assert.ok(home.includes("min-[380px]:grid-cols-3 md:grid-cols-4"));
});
