import { MAX_BOOK_IMPORT_ROWS } from "./book-import-limits.mjs";

const HEADERS = [
  "product_name", "product_type", "affiliate_url", "image_url", "slug",
  "description", "author_names", "publisher_name", "brand_name",
  "instructor_names", "category_paths", "primary_category", "isbn",
  "edition", "page_count", "language", "country", "weight_kg",
  "cost_price", "selling_price", "list_price", "sales_type", "bestseller",
];

const ALIASES = {
  product_name: ["product_name", "productName", "book_name", "bookName", "book_title", "bookTitle", "title"],
  product_type: ["product_type", "productType"],
  affiliate_url: ["affiliate_url", "affiliateUrl", "affiliate_link", "affiliateLink"],
  image_url: ["image_url", "imageUrl", "image", "cover_image", "coverImage", "thumbnail_url", "thumbnailUrl", "thumbnail", "book_image", "bookImage", "product_image", "productImage"],
  slug: ["slug"],
  description: ["description"],
  author_names: ["author_names", "authorNames", "authors"],
  publisher_name: ["publisher_name", "publisherName", "publisher"],
  brand_name: ["brand_name", "brandName", "brand"],
  instructor_names: ["instructor_names", "instructorNames", "instructors"],
  category_paths: ["category_paths", "categoryPaths", "categories"],
  primary_category: ["primary_category", "primaryCategory"],
  isbn: ["isbn"],
  edition: ["edition"],
  page_count: ["page_count", "pageCount"],
  language: ["language"],
  country: ["country"],
  weight_kg: ["weight_kg", "weightKg"],
  cost_price: ["cost_price", "costPrice"],
  selling_price: ["selling_price", "sellingPrice"],
  list_price: ["list_price", "listPrice"],
  sales_type: ["sales_type", "salesType"],
  bestseller: ["bestseller", "bestSeller"],
};
const MULTI_VALUE_FIELDS = new Set(["author_names", "instructor_names", "category_paths"]);

function message(language, bn, en) {
  return language === "en" ? en : bn;
}

class JsonCatalogImportError extends Error {
  constructor(messageText) {
    super(messageText);
    this.name = "JsonCatalogImportError";
  }
}

function csvCell(value) {
  const text = value == null ? "" : String(value);
  return `"${text.replace(/"/g, '""')}"`;
}

function fieldValue(record, header, rowNumber, language) {
  let value;
  for (const alias of ALIASES[header]) {
    const candidate = record[alias];
    if (candidate === undefined || candidate === null) continue;
    if (typeof candidate === "string" && candidate.trim() === "") continue;
    if (MULTI_VALUE_FIELDS.has(header) && Array.isArray(candidate) && candidate.length === 0) continue;
    value = candidate;
    break;
  }
  if (value === undefined || value === null) return "";

  if (MULTI_VALUE_FIELDS.has(header) && Array.isArray(value)) {
    if (value.some((item) => typeof item !== "string")) {
      throw new JsonCatalogImportError(message(language,
        `JSON-এর ${rowNumber} নম্বর row-এর ${header} ফিল্ডে শুধু string array গ্রহণযোগ্য।`,
        `JSON row ${rowNumber}: ${header} must be an array of strings.`,
      ));
    }
    return value.map((item) => item.trim()).filter(Boolean).join("|");
  }
  if (typeof value === "object" || Array.isArray(value)) {
    throw new JsonCatalogImportError(message(language,
      `JSON-এর ${rowNumber} নম্বর row-এর ${header} ফিল্ডে object/array দেওয়া যাবে না; scalar value দিন।`,
      `JSON row ${rowNumber}: ${header} must be a scalar value, not an object or array.`,
    ));
  }
  return String(value);
}

export function jsonCatalogToCsv(source, language = "bn") {
  let parsed;
  try {
    parsed = JSON.parse(source.replace(/^\\uFEFF/, ""));
  } catch {
    throw new JsonCatalogImportError(message(language,
      "JSON ফাইলটি সঠিক format-এ নেই। বৈধ JSON দিয়ে আবার চেষ্টা করুন।",
      "The JSON file is malformed. Check the JSON syntax and try again.",
    ));
  }

  const records = Array.isArray(parsed)
    ? parsed
    : typeof parsed === "object" && parsed !== null
      ? parsed.products ?? parsed.items
      : null;

  if (!Array.isArray(records)) {
    throw new JsonCatalogImportError(message(language,
      "JSON ফাইলে একটি array অথবা products/items array থাকতে হবে।",
      "JSON must be an array or an object containing a products/items array.",
    ));
  }
  if (records.length === 0) {
    throw new JsonCatalogImportError(message(language,
      "JSON অ্যারেতে কোনো প্রোডাক্ট নেই। অন্তত একটি প্রোডাক্ট যোগ করুন।",
      "The JSON array is empty. Add at least one product.",
    ));
  }
  if (records.length > MAX_BOOK_IMPORT_ROWS) {
    throw new JsonCatalogImportError(message(language,
      `একবারে সর্বোচ্চ ${MAX_BOOK_IMPORT_ROWS}টি প্রোডাক্টের JSON ইমপোর্ট করা যাবে।`,
      `JSON imports are limited to ${MAX_BOOK_IMPORT_ROWS} products at a time.`,
    ));
  }

  const rows = records.map((record, index) => {
    const rowNumber = index + 1;
    if (typeof record !== "object" || record === null || Array.isArray(record)) {
      throw new JsonCatalogImportError(message(language,
        `JSON-এর ${rowNumber} নম্বর row একটি object হতে হবে।`,
        `JSON row ${rowNumber} must be an object.`,
      ));
    }
    const row = Object.fromEntries(HEADERS.map((header) => [
      header, fieldValue(record, header, rowNumber, language),
    ]));

    const hasExplicitSalesType = ALIASES.sales_type.some((alias) =>
      record[alias] !== undefined && record[alias] !== null
      && !(typeof record[alias] === "string" && record[alias].trim() === ""));
    const isLegacyAffiliate = !hasExplicitSalesType
      && (Object.hasOwn(record, "book_name") || Object.hasOwn(record, "bookName"))
      && row.affiliate_url !== "";
    if (isLegacyAffiliate) row.sales_type = "affiliate";

    if (row.sales_type.trim().toLowerCase() === "direct" && row.affiliate_url.trim()) {
      throw new JsonCatalogImportError(message(language,
        `JSON-এর ${rowNumber} নম্বর row-তে sales_type "direct", কিন্তু affiliate_url ফাঁকা নয়। Direct পণ্যে affiliate_url ফাঁকা রাখুন।`,
        `JSON row ${rowNumber} has sales_type "direct" with a non-empty affiliate_url. Clear affiliate_url for direct products.`,
      ));
    }
    return row;
  });

  return [
    HEADERS.join(","),
    ...rows.map((row) => HEADERS.map((header) => csvCell(row[header])).join(",")),
  ].join("\n");
}
