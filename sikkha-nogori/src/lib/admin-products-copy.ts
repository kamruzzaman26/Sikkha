export type AdminProductsLanguage = "bn" | "en";

export const adminProductsCopy: Record<string, Record<AdminProductsLanguage, string>> = {
  "Products & Affiliate Links": { bn: "প্রোডাক্ট ও অ্যাফিলিয়েট লিংক", en: "Products & Affiliate Links" },
  "Product Management": { bn: "প্রোডাক্ট ব্যবস্থাপনা", en: "Product Management" },
  "Product Catalog": { bn: "প্রোডাক্ট ক্যাটালগ", en: "Product Catalog" },
  "Search name, slug, category, author, publisher, or description": { bn: "নাম, slug, ক্যাটাগরি, লেখক, প্রকাশক বা বিবরণ খুঁজুন", en: "Search name, slug, category, author, publisher, or description" },
  "Apply Filters": { bn: "ফিল্টার প্রয়োগ", en: "Apply Filters" },
  "Clear Filters": { bn: "ফিল্টার মুছুন", en: "Clear Filters" },
  "Deleted Affiliate Links": { bn: "মুছে ফেলা অ্যাফিলিয়েট লিংক", en: "Deleted Affiliate Links" },
  "Bulk Import Products (CSV / XLSX)": { bn: "বাল্ক প্রোডাক্ট ইমপোর্ট (CSV / XLSX)", en: "Bulk Import Products (CSV / XLSX)" },
  "Import rules & required columns": { bn: "ইমপোর্ট নিয়ম ও প্রয়োজনীয় কলাম", en: "Import rules & required columns" },
  "Download CSV Template": { bn: "CSV টেমপ্লেট ডাউনলোড", en: "Download CSV Template" },
  "Open in Excel or Google Sheets to save as .xlsx": { bn: "Excel বা Google Sheets-এ খুলে .xlsx হিসেবে সেভ করুন", en: "Open in Excel or Google Sheets to save as .xlsx" },
  "Preview & Validate": { bn: "প্রিভিউ ও যাচাই", en: "Preview & Validate" },
  "Loading file…": { bn: "ফাইল পড়া হচ্ছে…", en: "Loading file…" },
  "Validating…": { bn: "যাচাই হচ্ছে…", en: "Validating…" },
  "Copied": { bn: "কপি হয়েছে", en: "Copied" },
  "Confirm import of {count} validated products?": { bn: "যাচাইকৃত {count}টি প্রোডাক্ট ইমপোর্ট নিশ্চিত করবেন?", en: "Confirm import of {count} validated products?" },
};

export function adminProductsText(key: string, language: AdminProductsLanguage): string {
  return adminProductsCopy[key]?.[language] ?? key;
}
