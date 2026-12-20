import assert from "node:assert/strict";
import { test } from "node:test";
import { MAX_BOOK_IMPORT_ROWS } from "./book-import-limits.mjs";
import { jsonCatalogToCsv } from "./json-catalog-import.mjs";
import { prepareBookImportCsv } from "./book-import-csv.mjs";

const partnerDomains = new Map([
  ["rkmri.co", "rokomari"],
  ["10ms.io", "10_minute_school"],
]);
const headers = [
  "product_name","product_type","affiliate_url","image_url","slug","description",
  "author_names","publisher_name","brand_name","instructor_names","category_paths",
  "primary_category","isbn","edition","page_count","language","country","weight_kg",
  "cost_price","selling_price","list_price","sales_type","bestseller",
];
function parseJson(value, language = "bn") {
  return prepareBookImportCsv(jsonCatalogToCsv(JSON.stringify(value), language), partnerDomains);
}
function csvRows(csv) {
  const lines = csv.split("\n");
  return { headers: lines[0].split(","), rows: lines.slice(1) };
}

test("maps complete direct-sale product data and safely escapes Bengali CSV content", () => {
  const source = {
    product_name: "বাংলা প্যাকেজ", product_type: "package", sales_type: "direct",
    image_url: "https://images.example.com/package.jpg", slug: "bangla-package",
    description: 'প্রথম লাইন, বাংলা কমা। "বিশেষ অফার"\nদ্বিতীয় লাইন',
    cost_price: 450, selling_price: 650, list_price: 700,
    category_paths: ["Courses › বাংলা", "Packages › বিশেষ"], primary_category: "Courses › বাংলা",
    affiliate_url: "",
  };
  const csv = jsonCatalogToCsv(JSON.stringify([source]));
  const parsed = prepareBookImportCsv(csv, partnerDomains);
  assert.equal(parsed.rows[0].status, "ready");
  assert.equal(parsed.rows[0].salesType, "direct");
  assert.equal(parsed.rows[0].affiliateUrl, "");
  assert.match(csv, /"প্রথম লাইন, বাংলা কমা। ""বিশেষ অফার""\nদ্বিতীয় লাইন"/);
  assert.match(csv, /"Courses › বাংলা\|Packages › বিশেষ"/);
  assert.equal(csvRows(csv).headers.length, headers.length);
});

test("maps complete affiliate book metadata and bestseller flag", () => {
  const parsed = parseJson([{
    product_name: "আলোর পথ", product_type: "book", sales_type: "affiliate",
    affiliate_url: "https://rkmri.co/book/123", image_url: "https://images.example.com/book.jpg",
    author_names: ["লেখক এক", "লেখক দুই"], publisher_name: "সমকালীন প্রকাশন",
    selling_price: 520, list_price: 600, bestseller: true,
  }]);
  assert.equal(parsed.rows[0].status, "ready");
  assert.deepEqual(parsed.rows[0].authors, ["লেখক এক", "লেখক দুই"]);
  assert.deepEqual(parsed.rows[0].publishers, ["সমকালীন প্রকাশন"]);
  assert.equal(parsed.rows[0].bestseller, true);
});

test("maps affiliate course instructor arrays and partner URL", () => {
  const parsed = parseJson([{
    product_name: "স্পোকেন ইংলিশ", product_type: "course", sales_type: "affiliate",
    affiliate_url: "https://10ms.io/course/english", image_url: "https://images.example.com/course.jpg",
    instructor_names: ["শিক্ষক এক", "", "শিক্ষক দুই"],
  }]);
  assert.equal(parsed.rows[0].status, "ready");
  assert.deepEqual(parsed.rows[0].instructors, ["শিক্ষক এক", "শিক্ষক দুই"]);
});

test("preserves mixed direct, affiliate, and legacy three-column JSON records", () => {
  const parsed = parseJson([
    { product_name: "নিজস্ব পণ্য", product_type: "package", sales_type: "direct", image_url: "https://images.example.com/direct.jpg", selling_price: 900, affiliate_url: "" },
    { product_name: "অ্যাফিলিয়েট বই", product_type: "book", sales_type: "affiliate", affiliate_url: "https://rkmri.co/book/2", image_url: "https://images.example.com/affiliate.jpg" },
    { book_name: "পুরোনো বই", affiliate_url: "https://rkmri.co/book/3", image_url: "https://images.example.com/legacy.jpg" },
  ]);
  assert.deepEqual(parsed.rows.map((row) => row.status), ["ready", "ready", "ready"]);
  assert.deepEqual(parsed.rows.map((row) => row.salesType), ["direct", "affiliate", "affiliate"]);
  assert.equal(parsed.rows[0].affiliateUrl, "");
  assert.equal(parsed.rows[2].bookName, "পুরোনো বই");
});

test("never treats product_url or productUrl as affiliate_url", () => {
  const csv = jsonCatalogToCsv(JSON.stringify([
    { product_name: "Direct A", product_url: "https://shop.example/a" },
    { product_name: "Direct B", productUrl: "https://shop.example/b" },
  ]));
  const rows = csvRows(csv).rows;
  assert.match(rows[0], /,"",""/);
  assert.match(rows[1], /,"",""/);
});

test("skips blank aliases and converts null or missing values to empty cells", () => {
  const csv = jsonCatalogToCsv(JSON.stringify([{
    product_name: "", productName: "বৈধ নাম", description: "   ", title: "fallback",
    affiliate_url: null, image_url: undefined, cost_price: null,
  }]));
  assert.match(csv, /"বৈধ নাম"/);
  assert.match(csv, /"বৈধ নাম","","",""/);
  assert.match(csv, /,"",""/);
});

test("joins multi-value arrays with the parser's pipe separator, skips empty-array aliases, and rejects invalid scalar shapes", () => {
  const csv = jsonCatalogToCsv(JSON.stringify([{
    product_name: "বই", author_names: ["লেখক ১", "", "লেখক ২"],
    authors: ["বিকল্প লেখক"], instructor_names: ["শিক্ষক ১", "শিক্ষক ২"],
    category_paths: ["Books › A", "Books › B"],
  }]));
  assert.match(csv, /"লেখক ১\|লেখক ২"/);
  assert.match(csv, /"শিক্ষক ১\|শিক্ষক ২"/);
  assert.match(csv, /"Books › A\|Books › B"/);
  assert.throws(() => jsonCatalogToCsv(JSON.stringify([{ product_name: { nested: true } }])), /1 নম্বর row.*product_name/);
  assert.throws(() => jsonCatalogToCsv(JSON.stringify([{ selling_price: ["12"] }])), /selling_price.*scalar/);
  assert.throws(() => jsonCatalogToCsv(JSON.stringify([{ author_names: [null] }])), /author_names.*string array/);
  assert.throws(() => jsonCatalogToCsv(JSON.stringify([{ category_paths: ["A", 2] }])), /category_paths.*string array/);
  assert.throws(() => jsonCatalogToCsv(JSON.stringify(["abc"])), /row একটি object/);
});

test("rejects contradictory direct sales type and affiliate URL with localized errors", () => {
  const record = [{ product_name: "Direct", sales_type: "direct", affiliate_url: "https://rkmri.co/x" }];
  assert.throws(() => jsonCatalogToCsv(JSON.stringify(record)), /sales_type "direct".*affiliate_url ফাঁকা নয়/);
  assert.throws(() => jsonCatalogToCsv(JSON.stringify(record), "en"), /sales_type "direct".*non-empty affiliate_url/);
});

test("accepts JSON arrays and products/items wrapper objects", () => {
  assert.match(jsonCatalogToCsv(JSON.stringify([{ title: "বই", imageUrl: "https://images.example.com/a.jpg" }])), /"বই"/);
  assert.match(jsonCatalogToCsv(JSON.stringify({ products: [{ productName: "বই ২" }] })), /"বই ২"/);
  assert.match(jsonCatalogToCsv(JSON.stringify({ items: [{ bookName: "বই ৩" }] })), /"বই ৩"/);
});

test("strips a leading UTF-8 BOM before parsing JSON", () => {
  const csv = jsonCatalogToCsv('\\uFEFF[{"product_name":"BOM বই"}]');
  assert.match(csv, /"BOM বই"/);
});

test("rejects malformed JSON, empty arrays, and invalid record shapes", () => {
  assert.throws(() => jsonCatalogToCsv("{broken", "bn"), /JSON ফাইলটি/);
  assert.throws(() => jsonCatalogToCsv("{broken", "en"), /malformed/);
  assert.throws(() => jsonCatalogToCsv("[]"), /কোনো প্রোডাক্ট নেই/);
  assert.throws(() => jsonCatalogToCsv("[]", "en"), /array is empty/);
  assert.throws(() => jsonCatalogToCsv("[null]"), /object হতে হবে/);
});

test("enforces the configured 500-row import limit", () => {
  const rows = Array.from({ length: MAX_BOOK_IMPORT_ROWS }, (_, index) => ({ product_name: `বই ${index + 1}` }));
  assert.equal(jsonCatalogToCsv(JSON.stringify(rows)).split("\n").length, MAX_BOOK_IMPORT_ROWS + 1);
  rows.push({ product_name: "সীমার বাইরে" });
  assert.throws(() => jsonCatalogToCsv(JSON.stringify(rows)), /সর্বোচ্চ 500/);
  assert.throws(() => jsonCatalogToCsv(JSON.stringify(rows), "en"), /limited to 500/);
});
