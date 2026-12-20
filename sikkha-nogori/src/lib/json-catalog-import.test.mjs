import assert from "node:assert/strict";
import { test } from "node:test";
import { MAX_BOOK_IMPORT_ROWS } from "./book-import-limits.mjs";
import { jsonCatalogToCsv } from "./json-catalog-import.mjs";

test("accepts JSON arrays and maps product-name, affiliate, and image aliases", () => {
  const csv = jsonCatalogToCsv(JSON.stringify([
    { book_name: "বই ১", affiliate_url: "https://rkmri.co/1", image_url: "https://img.example/1.jpg" },
    { bookName: "বই ২", affiliateUrl: "https://rkmri.co/2", imageUrl: "https://img.example/2.jpg" },
    { productName: "বই ৩", affiliateLink: "https://rkmri.co/3", coverImage: "https://img.example/3.jpg" },
    { product_name: "বই ৪", productUrl: "https://rkmri.co/4", thumbnailUrl: "https://img.example/4.jpg" },
    { book_title: "বই ৫", affiliate_url: "https://rkmri.co/5", bookImage: "https://img.example/5.jpg" },
    { title: "বই ৬", affiliateUrl: "https://rkmri.co/6", productImage: "https://img.example/6.jpg" },
  ]));
  assert.match(csv, /^book_name,affiliate_url,image_url/);
  assert.match(csv, /"বই ১","https:\/\/rkmri\.co\/1","https:\/\/img\.example\/1\.jpg"/);
  assert.match(csv, /"বই ৩","https:\/\/rkmri\.co\/3","https:\/\/img\.example\/3\.jpg"/);
  assert.match(csv, /"বই ৬","https:\/\/rkmri\.co\/6","https:\/\/img\.example\/6\.jpg"/);
});

test("accepts products and items wrapper objects", () => {
  assert.match(jsonCatalogToCsv(JSON.stringify({ products: [{ title: "বই", imageUrl: "https://img.example/a.jpg" }] })), /"বই",""/);
  assert.match(jsonCatalogToCsv(JSON.stringify({ items: [{ bookName: "বই ২" }] })), /"বই ২"/);
});

test("rejects malformed JSON with localized errors", () => {
  assert.throws(() => jsonCatalogToCsv("{broken", "bn"), /JSON ফাইলটি/);
  assert.throws(() => jsonCatalogToCsv("{broken", "en"), /malformed/);
});

test("rejects empty arrays and invalid record shapes", () => {
  assert.throws(() => jsonCatalogToCsv("[]"), /কোনো প্রোডাক্ট নেই/);
  assert.throws(() => jsonCatalogToCsv("[]", "en"), /array is empty/);
  assert.throws(() => jsonCatalogToCsv("[null]"), /object হতে হবে/);
});

test("enforces the configured 500-row import limit", () => {
  const rows = Array.from({ length: MAX_BOOK_IMPORT_ROWS }, (_, index) => ({ title: `বই ${index + 1}` }));
  assert.equal(jsonCatalogToCsv(JSON.stringify(rows)).split("\n").length, MAX_BOOK_IMPORT_ROWS + 1);
  rows.push({ title: "সীমার বাইরে" });
  assert.throws(() => jsonCatalogToCsv(JSON.stringify(rows)), /সর্বোচ্চ 500/);
  assert.throws(() => jsonCatalogToCsv(JSON.stringify(rows), "en"), /limited to 500/);
});
