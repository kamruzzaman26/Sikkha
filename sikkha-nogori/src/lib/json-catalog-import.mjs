import { MAX_BOOK_IMPORT_ROWS } from "./book-import-limits.mjs";

function csvCell(value) {
  const text =
    typeof value === "string"
      ? value
      : typeof value === "number" || typeof value === "boolean"
        ? String(value)
        : value == null
          ? ""
          : JSON.stringify(value) ?? "";
  return `"${text.replace(/"/g, '""')}"`;
}

function message(language, bn, en) {
  return language === "en" ? en : bn;
}

export function jsonCatalogToCsv(source, language = "bn") {
  let parsed;
  try {
    parsed = JSON.parse(source);
  } catch {
    throw new Error(message(language,
      "JSON ফাইলটি সঠিক format-এ নেই। বৈধ JSON দিয়ে আবার চেষ্টা করুন。",
      "The JSON file is malformed. Check the JSON syntax and try again.",
    ));
  }

  const records = Array.isArray(parsed)
    ? parsed
    : typeof parsed === "object" && parsed !== null
      ? parsed.products ?? parsed.items
      : null;

  if (!Array.isArray(records)) {
    throw new Error(message(language,
      "JSON ফাইলে একটি array অথবা products/items array থাকতে হবে。",
      "JSON must be an array or an object containing a products/items array.",
    ));
  }
  if (records.length === 0) {
    throw new Error(message(language,
      "JSON অ্যারেতে কোনো প্রোডাক্ট নেই। অন্তত একটি প্রোডাক্ট যোগ করুন。",
      "The JSON array is empty. Add at least one product.",
    ));
  }
  if (records.length > MAX_BOOK_IMPORT_ROWS) {
    throw new Error(message(language,
      `একবারে সর্বোচ্চ ${MAX_BOOK_IMPORT_ROWS}টি প্রোডাক্টের JSON ইমপোর্ট করা যাবে。`,
      `JSON imports are limited to ${MAX_BOOK_IMPORT_ROWS} products at a time.`,
    ));
  }

  const aliases = {
    book_name: ["book_name", "bookName", "productName", "product_name", "book_title", "title"],
    affiliate_url: ["affiliate_url", "affiliateUrl", "affiliate_link", "affiliateLink", "product_url", "productUrl"],
    image_url: ["image_url", "imageUrl", "image", "cover_image", "coverImage", "thumbnail_url", "thumbnailUrl", "thumbnail", "book_image", "bookImage", "product_image", "productImage"],
  };
  const headers = ["book_name", "affiliate_url", "image_url"];
  const rows = records.map((record, index) => {
    if (typeof record !== "object" || record === null || Array.isArray(record)) {
      throw new Error(message(language,
        `JSON-এর ${index + 1} নম্বর row একটি object হতে হবে。`,
        `JSON row ${index + 1} must be an object.`,
      ));
    }
    return headers.map((header) => {
      const value = aliases[header]
        .map((key) => record[key])
        .find((candidate) => candidate !== undefined && candidate !== null);
      return csvCell(value);
    });
  });
  return [headers.join(","), ...rows.map((row) => row.join(","))].join("\n");
}
