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
  "Needs correction": { bn: "সংশোধন প্রয়োজন", en: "Needs correction" },
  "Total products": { bn: "মোট প্রোডাক্ট", en: "Total products" },
  "Published products": { bn: "প্রকাশিত প্রোডাক্ট", en: "Published products" },
  "Draft products": { bn: "ড্রাফট প্রোডাক্ট", en: "Draft products" },
  "Active affiliate links": { bn: "সক্রিয় অ্যাফিলিয়েট লিংক", en: "Active affiliate links" },
  "View storefront": { bn: "স্টোরফ্রন্ট দেখুন", en: "View storefront" },
  "Sign out": { bn: "সাইন আউট", en: "Sign out" },
  "Product Type": { bn: "প্রোডাক্টের ধরন", en: "Product Type" },
  "Archive Status": { bn: "আর্কাইভ অবস্থা", en: "Archive Status" },
  "Publication Status": { bn: "প্রকাশনার অবস্থা", en: "Publication Status" },
  "All Types": { bn: "সব ধরন", en: "All Types" },
  "All Products": { bn: "সব প্রোডাক্ট", en: "All Products" },
  "Not Archived": { bn: "আর্কাইভ করা হয়নি", en: "Not Archived" },
  "Archived": { bn: "আর্কাইভ করা", en: "Archived" },
  "All Statuses": { bn: "সব অবস্থা", en: "All Statuses" },
  "Published": { bn: "প্রকাশিত", en: "Published" },
  "Draft": { bn: "ড্রাফট", en: "Draft" },
  "Showing {shown} products · {total} total": { bn: "{shown}টি প্রোডাক্ট দেখানো হচ্ছে · মোট {total}টি", en: "Showing {shown} products · {total} total" },
  "Confirm import of {count} validated products?": { bn: "যাচাইকৃত {count}টি প্রোডাক্ট ইমপোর্ট নিশ্চিত করবেন?", en: "Confirm import of {count} validated products?" },
};

export function adminProductsText(key: string, language: AdminProductsLanguage): string {
  return adminProductsCopy[key]?.[language] ?? key;
}
