"use server";

import { createHash } from "node:crypto";
import { revalidatePath } from "next/cache";
import { prepareBookImportCsv } from "@/lib/book-import-csv.mjs";
import {
  autoCategorySlug, buildCategoryPathIndex, categoryGroupForProductType, planMissingCategories, resolveRowCategories,
} from "@/lib/import-category-resolution.mjs";
import type { BookImportActionResult, BookImportRowResult, BookImportRowStatus } from "@/lib/book-import-types";
import { requireAdmin } from "@/lib/supabase/admin";

type ImportRpcRow = {
  row_number: number;
  status: "ready" | "imported" | "duplicate" | "failed" | "invalid";
  reason: string | null;
};

function isImportRpcRow(value: unknown): value is ImportRpcRow {
  if (typeof value !== "object" || value === null) return false;
  const row = value as Record<string, unknown>;
  return typeof row.row_number === "number" && Number.isInteger(row.row_number)
    && ["ready","imported","duplicate","failed","invalid"].includes(String(row.status))
    && (row.reason === null || typeof row.reason === "string");
}

function generatedSlug(name: string): string {
  const identity = name.normalize("NFKC").trim().toLocaleLowerCase("bn");
  const digest = createHash("sha256").update(identity).digest("hex").slice(0, 32);
  return `product-${digest}`;
}

function reasonForDatabaseCode(code: string | null): string {
  const messages: Record<string,string> = {
    duplicate_name: "এই নামে একটি পণ্য আগে থেকেই আছে।",
    duplicate_url: "এই Affiliate URL আগে থেকেই ব্যবহৃত হয়েছে।",
    duplicate_slug: "এই URL slug আগে থেকেই ব্যবহৃত হয়েছে।",
    invalid_name: "পণ্যের নাম সঠিক নয়।",
    invalid_description: "Description সর্বোচ্চ ৫০০০ অক্ষর হতে পারবে।",
    invalid_slug: "Slug সঠিক নয়।",
    invalid_url: "Affiliate URL সঠিক নয়।",
    invalid_image_url: "Image URL সঠিক নয়।",
    partner_not_approved: "Affiliate URL-এর partner অনুমোদিত নয়।",
    invalid_product_type: "Product Type সক্রিয় তালিকায় পাওয়া যায়নি।",
    invalid_sales_type: "Sales Type সঠিক নয়।",
    direct_price_required: "Direct পণ্যের Selling Price আবশ্যক।",
    invalid_price: "Selling Price সঠিক নয়।",
    invalid_cost_price: "Cost Price সঠিক নয়।",
    invalid_list_price: "List Price Selling Price-এর চেয়ে কম হতে পারবে না।",
    invalid_page_count: "Page Count সঠিক নয়।",
    invalid_weight: "Weight সঠিক নয়।",
    category_not_found: "এক বা একাধিক Category Path পাওয়া যায়নি।",
    primary_category_not_selected: "Primary Category নির্বাচিত Category-র মধ্যে নেই।",
    direct_product_must_not_have_affiliate_url: "Direct পণ্যের Affiliate URL ফাঁকা রাখতে হবে।",
    database_constraint: "Database validation এই row গ্রহণ করেনি।",
  };
  return messages[code ?? ""] ?? "এই row সংরক্ষণ করা যায়নি।";
}

async function validateRows(csvText: string, mode: "preview" | "commit", createMissingCategories = false): Promise<BookImportActionResult> {
  const { supabase } = await requireAdmin("admin");
  const { data: partnerDomains, error: domainsError } = await supabase
    .from("affiliate_partner_domains").select("partner, hostname");
  if (domainsError) throw new Error("Unable to load approved affiliate partner domains.", { cause: domainsError });

  const partnerByHostname = new Map((partnerDomains ?? []).map(({partner,hostname}) => [hostname,partner]));
  const prepared = prepareBookImportCsv(csvText, partnerByHostname);
  if (prepared.error) return { error: prepared.error, rows: [] };

  // Accept leaf names or partial paths and map them to the live full path, so categories
  // added in the admin work immediately. With createMissingCategories, unknown names are
  // created (active, top level unless a full path is given) on commit and only listed on preview.
  let newCategories: string[] = [];
  const loadCategories = async () => {
    const { data, error } = await supabase
      .from("categories").select("id, parent_id, name, category_group, is_active").limit(5000);
    if (error || !data) {
      console.error("Unable to load categories for import resolution.", error);
      return null;
    }
    return data;
  };
  const categoryRows = await loadCategories();
  if (categoryRows) {
    const originals = new Map(prepared.rows.map((row) => [row.rowNumber, { categories: [...row.categories], primary: row.primaryCategory }]));
    const resolveAll = (rows: typeof prepared.rows, tree: NonNullable<typeof categoryRows>, allowCreate: boolean) => {
      const index = buildCategoryPathIndex(tree);
      const missingByGroup = new Map<string, Set<string>>();
      const missingPerRow = new Map<number, string[]>();
      for (const row of rows) {
        if (row.status !== "ready") continue;
        const original = originals.get(row.rowNumber)!;
        const resolution = resolveRowCategories(index, row.productType, original.categories, original.primary, { allowCreate });
        if (resolution.reasons.length) {
          row.status = "invalid";
          row.reasons.push(...resolution.reasons);
          continue;
        }
        row.categories = resolution.categories;
        row.primaryCategory = resolution.primaryCategory;
        if (resolution.missing.length) {
          const group = categoryGroupForProductType(row.productType);
          const set = missingByGroup.get(group) ?? new Set<string>();
          resolution.missing.forEach((path: string) => set.add(path));
          missingByGroup.set(group, set);
          missingPerRow.set(row.rowNumber, resolution.missing);
        }
      }
      return { missingByGroup, missingPerRow };
    };

    const first = resolveAll(prepared.rows, categoryRows, createMissingCategories);
    if (first.missingByGroup.size > 0) {
      const steps: ReturnType<typeof planMissingCategories>["steps"] = [];
      for (const [group, paths] of first.missingByGroup) {
        const plan = planMissingCategories(categoryRows, group, [...paths]);
        steps.push(...plan.steps);
        plan.conflicts.forEach((conflict: { path: string; name: string }) => {
          for (const row of prepared.rows) {
            if (first.missingPerRow.get(row.rowNumber)?.includes(conflict.path) && row.status === "ready") {
              row.status = "invalid";
              row.reasons.push(`Category "${conflict.name}" নিষ্ক্রিয়; আগে সক্রিয় করুন অথবা অন্য নাম দিন।`);
            }
          }
        });
      }
      newCategories = steps.map((step) => step.path);

      if (mode === "commit") {
        const ids = new Map<string, string>();
        for (const step of steps) {
          const parentId = step.parentId ?? (step.parentPath ? ids.get(`${step.group}|${step.parentPath}`) ?? null : null);
          if (step.parentPath && !parentId) continue;
          const slug = autoCategorySlug(step.group, createHash("sha1").update(`${step.group}|${step.path}`).digest("hex"));
          const { data: inserted, error: insertError } = await supabase.from("categories")
            .insert({ name: step.name, slug, parent_id: parentId, category_group: step.group, is_active: true, sort_order: 0, source: "csv-import" })
            .select("id").maybeSingle();
          if (insertError && insertError.code !== "23505") {
            console.error("Unable to create an imported category.", insertError);
            return { error: "নতুন ক্যাটাগরি তৈরি করা যায়নি। কোনো পণ্য সংরক্ষণ করা হয়নি।", rows: [], newCategories };
          }
          if (inserted) ids.set(`${step.group}|${step.path}`, inserted.id);
        }
        const refreshed = await loadCategories();
        if (!refreshed) return { error: "ক্যাটাগরি যাচাই করা যায়নি। কোনো পণ্য সংরক্ষণ করা হয়নি।", rows: [], newCategories };
        resolveAll(prepared.rows, refreshed, false);
      } else {
        // Preview: the RPC cannot see categories that do not exist yet, so leave them out of
        // the dry run; every other check still runs.
        for (const row of prepared.rows) {
          const missing = first.missingPerRow.get(row.rowNumber);
          if (!missing || row.status !== "ready") continue;
          row.categories = row.categories.filter((path: string) => !missing.includes(path));
          if (missing.includes(row.primaryCategory)) row.primaryCategory = "";
        }
      }
    }
  }

  const resultRows: BookImportRowResult[] = prepared.rows.map((row) => ({
    rowNumber: row.rowNumber, bookName: row.productName, affiliateUrl: row.affiliateUrl,
    imageUrl: row.imageUrl, productType: row.productType, salesType: row.salesType,
    authors: row.authors, publishers: row.publishers, brands: row.brands, instructors: row.instructors, categories: row.categories,
    bestseller: row.bestseller, status: row.status as BookImportRowStatus, reasons: row.reasons,
  }));
  const candidates = prepared.rows.filter((row) => row.status === "ready");
  if (candidates.length === 0) return { rows: resultRows, newCategories };

  const { data, error } = await supabase.rpc("admin_import_catalog_products", {
    p_commit: mode === "commit",
    p_rows: candidates.map((row) => ({
      row_number: row.rowNumber,
      product_name: row.productName,
      slug: row.slug || generatedSlug(row.productName),
      product_type: row.productType,
      sales_type: row.salesType,
      description: row.description,
      authors: row.authors,
      publishers: row.publishers,
      brands: row.brands,
      instructors: row.instructors,
      categories: row.categories,
      primary_category: row.primaryCategory,
      affiliate_url: row.affiliateUrl || null,
      image_url: row.imageUrl || null,
      isbn: row.isbn || null,
      edition: row.edition || null,
      page_count: row.pageCount || null,
      language: row.language || null,
      country: row.country || null,
      weight_kg: row.weightKg || null,
      cost_price: row.costPrice || null,
      selling_price: row.sellingPrice || null,
      list_price: row.listPrice || null,
      bestseller: row.bestseller,
    })),
  });

  if (error) {
    if (error.code === "PGRST202" || error.code === "42883") {
      return { error: "Smart Catalog Import-এর database migration এখনো apply হয়নি। কোনো পণ্য সংরক্ষণ করা হয়নি।", rows: resultRows };
    }
    if (error.code === "42501") return { error: "Admin authorization যাচাই করা যায়নি।", rows: resultRows };
    throw new Error("Unable to validate or import catalog products.", { cause: error });
  }
  if (!Array.isArray(data) || !data.every(isImportRpcRow)) throw new Error("The catalog import RPC returned an invalid response.");

  const rpcByRow = new Map(data.map((row) => [row.row_number,row]));
  for (const result of resultRows) {
    if (result.status !== "ready") continue;
    const rpc = rpcByRow.get(result.rowNumber);
    if (!rpc) throw new Error(`The catalog import RPC omitted CSV row ${result.rowNumber}.`);
    if (rpc.status === "duplicate" || rpc.status === "invalid" || rpc.status === "failed") {
      result.status = rpc.status;
      result.reasons.push(reasonForDatabaseCode(rpc.reason));
    } else if (mode === "commit" && rpc.status === "imported") result.status = "imported";
    else if (mode === "preview" && rpc.status === "ready") result.status = "ready";
    else throw new Error(`Unexpected import status for CSV row ${result.rowNumber}.`);
  }

  if (mode === "commit" && resultRows.some((row) => row.status === "imported")) {
    for (const route of ["/admin","/admin/categories","/","/books","/books/[slug]","/courses","/courses/[slug]","/products","/products/[slug]","/wishlist"]) {
      if (route.includes("[slug]")) revalidatePath(route,"page");
      else revalidatePath(route);
    }
  }
  return { rows: resultRows, newCategories };
}

export async function previewBookImport(csvText: string, createMissingCategories = false): Promise<BookImportActionResult> {
  return validateRows(csvText, "preview", createMissingCategories === true);
}
export async function confirmBookImport(csvText: string, createMissingCategories = false): Promise<BookImportActionResult> {
  return validateRows(csvText, "commit", createMissingCategories === true);
}
