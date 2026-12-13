import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";

const cover = await readFile(new URL("../components/product-cover.tsx", import.meta.url), "utf8");
const card = await readFile(new URL("../components/catalog-product-card.tsx", import.meta.url), "utf8");
const bookCard = await readFile(new URL("../components/book-card.tsx", import.meta.url), "utf8");
const upload = await readFile(new URL("../components/admin-product-image-upload.tsx", import.meta.url), "utf8");

test("catalog covers set no-referrer and recover to a branded fallback", () => {
  assert.match(cover, /referrerPolicy="no-referrer"/);
  assert.match(cover, /onError=\{\(\) => setFailed\(true\)\}/);
  assert.match(cover, /!src \|\| failed/);
  assert.match(cover, /শিক্ষা নগরী/);
  assert.match(card, /<ProductCover/);
  assert.match(bookCard, /<ProductCover/);
});

test("admin uploads target product-images and render a safe preview", () => {
  assert.match(upload, /from\("product-images"\)/);
  assert.match(upload, /getPublicUrl\(path\)/);
  assert.match(upload, /referrerPolicy="no-referrer"/);
});
