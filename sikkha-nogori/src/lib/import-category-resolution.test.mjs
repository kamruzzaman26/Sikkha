import assert from "node:assert/strict";
import { test } from "node:test";
import {
  buildCategoryPathIndex, categoryGroupForProductType, normalizeCategoryText, resolveCategory, resolveRowCategories,
} from "./import-category-resolution.mjs";

const cat = (id, parent_id, name, category_group = "books", is_active = true) => ({ id, parent_id, name, category_group, is_active });
const categories = [
  cat("1", null, "ধর্মীয় বই"),
  cat("2", "1", "ইসলামি বই"),
  cat("3", "2", "ইসলামি সাহিত্য"),
  cat("4", "2", "ইসলামি আদর্শ ও মতবাদ"),
  cat("5", null, "উপন্যাস", "books", false),
  cat("6", "5", "চিরায়ত উপন্যাস"),
  cat("7", null, "বই"),
  cat("8", "7", "ইসলামি সাহিত্য"),
  cat("9", null, "কোর্স", "courses"),
];
const index = buildCategoryPathIndex(categories);

test("builds full paths only through active ancestors and per group", () => {
  const books = index.get("books");
  assert.ok(books.includes("ধর্মীয় বই › ইসলামি বই › ইসলামি আদর্শ ও মতবাদ"));
  assert.ok(!books.some((path) => path.includes("চিরায়ত উপন্যাস")));
  assert.deepEqual(index.get("courses"), ["কোর্স"]);
});

test("maps product types to category groups like the import RPC", () => {
  assert.equal(categoryGroupForProductType("book"), "books");
  assert.equal(categoryGroupForProductType("course"), "courses");
  assert.equal(categoryGroupForProductType("stationery"), "products");
});

test("resolves a unique leaf name to its full live path", () => {
  assert.deepEqual(resolveCategory(index, "books", "ইসলামি আদর্শ ও মতবাদ"), {
    status: "resolved", path: "ধর্মীয় বই › ইসলামি বই › ইসলামি আদর্শ ও মতবাদ",
  });
});

test("keeps an exact full path and tolerates separator spacing", () => {
  assert.equal(resolveCategory(index, "books", "ধর্মীয় বই›ইসলামি বই  ›  ইসলামি সাহিত্য").status, "exact");
  assert.equal(normalizeCategoryText(" A ›  B"), "A › B");
});

test("reports ambiguous leaf names with candidates and missing names", () => {
  const ambiguous = resolveCategory(index, "books", "ইসলামি সাহিত্য");
  assert.equal(ambiguous.status, "ambiguous");
  assert.equal(ambiguous.candidates.length, 2);
  assert.equal(resolveCategory(index, "books", "ইসলামি বই › ইসলামি সাহিত্য").status, "resolved");
  assert.equal(resolveCategory(index, "books", "থ্রিলার").status, "missing");
  assert.equal(resolveCategory(index, "books", "চিরায়ত উপন্যাস").status, "missing");
});

test("row resolution rewrites categories and primary, and lists problems by name", () => {
  const ok = resolveRowCategories(index, "book", ["ইসলামি আদর্শ ও মতবাদ"], "ইসলামি আদর্শ ও মতবাদ");
  assert.deepEqual(ok.reasons, []);
  assert.equal(ok.categories[0], "ধর্মীয় বই › ইসলামি বই › ইসলামি আদর্শ ও মতবাদ");
  assert.equal(ok.primaryCategory, ok.categories[0]);
  const bad = resolveRowCategories(index, "book", ["ইসলামি আদর্শ ও মতবাদ", "থ্রিলার"], "থ্রিলার");
  assert.equal(bad.reasons.length, 1);
  assert.match(bad.reasons[0], /"থ্রিলার" পাওয়া যায়নি/);
  const wrongGroup = resolveRowCategories(index, "stationery", ["ইসলামি আদর্শ ও মতবাদ"], "");
  assert.equal(wrongGroup.reasons.length, 1);
});

import { autoCategorySlug, planMissingCategories } from "./import-category-resolution.mjs";

test("allowCreate keeps unknown names as paths to create instead of failing", () => {
  const result = resolveRowCategories(index, "book", ["ইসলামি আদর্শ ও মতবাদ", "থ্রিলার"], "থ্রিলার", { allowCreate: true });
  assert.deepEqual(result.reasons, []);
  assert.deepEqual(result.missing, ["থ্রিলার"]);
  assert.equal(result.primaryCategory, "থ্রিলার");
  assert.equal(result.categories.length, 2);
});

test("plans parents before children and reuses existing parents", () => {
  const plan = planMissingCategories(categories, "books", ["থ্রিলার", "ধর্মীয় বই › ইসলামি বই › নতুন বিষয়", "নতুন মূল › উপশাখা", "থ্রিলার"]);
  assert.deepEqual(plan.conflicts, []);
  const byPath = Object.fromEntries(plan.steps.map((step) => [step.path, step]));
  assert.equal(byPath["থ্রিলার"].parentPath, null);
  assert.equal(byPath["থ্রিলার"].parentId, null);
  assert.equal(byPath["ধর্মীয় বই › ইসলামি বই › নতুন বিষয়"].parentId, "2");
  assert.equal(byPath["নতুন মূল › উপশাখা"].parentPath, "নতুন মূল");
  const order = plan.steps.map((step) => step.path);
  assert.ok(order.indexOf("নতুন মূল") < order.indexOf("নতুন মূল › উপশাখা"));
  assert.equal(plan.steps.length, 4);
});

test("a path through an inactive category is reported as a conflict", () => {
  const plan = planMissingCategories(categories, "books", ["উপন্যাস › নতুন"]);
  assert.equal(plan.steps.length, 0);
  assert.deepEqual(plan.conflicts, [{ path: "উপন্যাস › নতুন", name: "উপন্যাস" }]);
});

test("auto slugs are valid slugs", () => {
  assert.match(autoCategorySlug("books", "ab12cd34ef56ab12cd34"), /^[a-z0-9]+(?:-[a-z0-9]+)*$/);
});
