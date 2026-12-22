import "server-only";

import { createSupabasePublicServerClient, createSupabaseServiceRoleClient } from "@/lib/supabase/server";
import { getCategorySlug, type Book } from "@/lib/books";
import { collectCategoryIds, rootCategoryCounts } from "@/lib/category-tree.mjs";
import { logSupabaseError } from "@/lib/supabase/error-logging";

export type CatalogProduct = {
  id: string;
  title: string;
  slug: string;
  description: string;
  price: number | null;
  list_price: number | null;
  edition: string | null;
  isbn: string | null;
  page_count: number | null;
  language: string | null;
  country: string | null;
  weight_kg: number | string | null;
  product_type: string;
  category: string | null;
  author: string | null;
  publisher: string | null;
  image_url: string | null;
  image_path: string | null;
  commerce_mode: "affiliate" | "direct" | null;
  created_at: string;
  /** true/false only for in-house items with tracked stock; absent otherwise. */
  in_stock?: boolean | null;
  /** Average of approved reviews; absent when there are none. */
  rating_average?: number | null;
  rating_count?: number | null;
};

function isMissingCatalogSchema(error: { code?: string }): boolean {
  return ["42P01", "42703", "PGRST204", "PGRST205"].includes(
    error.code ?? "",
  );
}

/**
 * Adds an in-stock flag from the public `public_product_stock` view (id + boolean only,
 * never quantities). If the view is missing or fails, products are returned unchanged.
 */
async function withStockFlags(products: CatalogProduct[]): Promise<CatalogProduct[]> {
  const ids = products.filter((product) => product.commerce_mode === "direct").map((product) => product.id);
  if (ids.length === 0) return products;
  try {
    const supabase = createSupabasePublicServerClient();
    const { data, error } = await supabase
      .from("public_product_stock")
      .select("product_id, in_stock")
      .in("product_id", ids);
    if (error || !data) return products;
    const flags = new Map(data.map((row) => [row.product_id as string, Boolean(row.in_stock)]));
    return products.map((product) =>
      flags.has(product.id) ? { ...product, in_stock: flags.get(product.id) } : product,
    );
  } catch {
    return products;
  }
}

/** Adds average rating/count from approved reviews (public RLS). Failures leave products unchanged. */
async function withReviewStats(products: CatalogProduct[]): Promise<CatalogProduct[]> {
  const ids = products.map((product) => product.id);
  if (ids.length === 0) return products;
  try {
    const supabase = createSupabasePublicServerClient();
    const { data, error } = await supabase
      .from("product_reviews")
      .select("product_id, rating")
      .eq("status", "approved")
      .in("product_id", ids);
    if (error || !data || data.length === 0) return products;
    const totals = new Map<string, { sum: number; count: number }>();
    for (const row of data) {
      const entry = totals.get(row.product_id as string) ?? { sum: 0, count: 0 };
      entry.sum += Number(row.rating) || 0;
      entry.count += 1;
      totals.set(row.product_id as string, entry);
    }
    return products.map((product) => {
      const entry = totals.get(product.id);
      return entry
        ? { ...product, rating_average: Math.round((entry.sum / entry.count) * 10) / 10, rating_count: entry.count }
        : product;
    });
  } catch {
    return products;
  }
}

export type BookSort =
  | "name-asc"
  | "name-desc"
  | "newest"
  | "best-seller"
  | "price-low"
  | "price-high"
  | "discount-high"
  | "discount-low";

const bookPageSize = 24;
const catalogProductSelection =
  "id, title, slug, description, price, list_price, edition, isbn, page_count, language, country, weight_kg, product_type, category, author, publisher, image_url, image_path, commerce_mode, archived_at, created_at";

export type PublishedBookPage = {
  products: CatalogProduct[];
  total: number;
};

export type PublishedProductType = {
  slug: string;
  label: string;
};

function normalizeCatalogQuery(value: string): string {
  return value
    .normalize("NFKC")
    .trim()
    .slice(0, 100)
    .replace(/[^\p{L}\p{N}\s-]/gu, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export async function getPublishedCourses(category?: string): Promise<CatalogProduct[] | null> {
  const supabase = createSupabasePublicServerClient();
  let request = supabase
    .from("products")
    .select(catalogProductSelection)
    .eq("product_type", "course")
    .eq("status", "published")
    .eq("is_published", true)
    .is("archived_at", null)
    .not("commerce_mode", "is", null)
    .order("title")
    .limit(100);

  if (category) {
    const { data: rows, error: categoryError } = await supabase
      .from("categories")
      .select("id, parent_id, name")
      .eq("category_group", "courses")
      .eq("is_active", true)
      .limit(1000);
    if (categoryError || !rows) {
      request = request.eq("category", category);
    } else {
      const categoryIds = collectCategoryIds(rows, category);
      const { data: links, error: linkError } = categoryIds.length
        ? await supabase.from("product_categories").select("product_id").in("category_id", categoryIds).limit(1000)
        : { data: [], error: null };
      if (linkError) {
        request = request.eq("category", category);
      } else {
        const linkedIds = (links ?? []).map((row) => row.product_id as string);
        const { data: legacyRows } = await supabase
          .from("products")
          .select("id")
          .eq("product_type", "course")
          .eq("category", category)
          .limit(1000);
        const ids = [...new Set([...linkedIds, ...(legacyRows ?? []).map((row) => row.id as string)])];
        request = request.in("id", ids.length ? ids : [emptyUuid]);
      }
    }
  }

  const { data, error } = await request;

  if (error) {
    if (isMissingCatalogSchema(error)) {
      console.error(
        "Course catalog migration is missing from the configured database.",
        error,
      );
      return null;
    }
    throw new Error("Unable to load the course catalog.", { cause: error });
  }

  return data;
}

export async function getPublishedCourseBySlug(
  slug: string,
): Promise<CatalogProduct | null | undefined> {
  const supabase = createSupabasePublicServerClient();
  const { data, error } = await supabase
    .from("products")
    .select(
      catalogProductSelection,
    )
    .eq("product_type", "course")
    .eq("status", "published")
    .eq("is_published", true)
    .is("archived_at", null)
    .not("commerce_mode", "is", null)
    .eq("slug", slug)
    .maybeSingle();

  if (error) {
    if (isMissingCatalogSchema(error)) {
      console.error(
        "Course catalog migration is missing from the configured database.",
        error,
      );
      return null;
    }
    throw new Error("Unable to load the requested course.", { cause: error });
  }

  return data ?? undefined;
}

const emptyUuid = "00000000-0000-0000-0000-000000000000";

async function getBookCategoryProductIds(
  supabase: ReturnType<typeof createSupabasePublicServerClient>,
  category: string,
): Promise<string[] | null> {
  const { data: rows, error } = await supabase
    .from("categories")
    .select("id, parent_id, name")
    .in("category_group", category === "ই-বুক" ? ["books", "products"] : ["books"])
    .eq("is_active", true)
    .limit(1000);
  if (error || !rows) {
    return null;
  }

  const categoryIds = collectCategoryIds(rows, category);
  if (categoryIds.length === 0) {
    return null;
  }

  const { data: links, error: linkError } = await supabase
    .from("product_categories")
    .select("product_id")
    .in("category_id", categoryIds)
    .limit(1000);
  if (linkError || !links) {
    return null;
  }

  return [...new Set(links.map((link) => link.product_id as string))];
}

export async function getPublishedBooks({
  page,
  query,
  category,
  sort,
  pageSize = bookPageSize,
  inStock = false,
  authors = [],
  publishers = [],
  languages = [],
  brands = [],
  tags = [],
  collection,
  minPrice,
  maxPrice,
  minDiscount,
}: {
  page: number;
  query: string;
  category?: string;
  sort: BookSort;
  pageSize?: number;
  inStock?: boolean;
  authors?: string[];
  publishers?: string[];
  languages?: string[];
  /** Entity / tag / collection slugs from the URL. */
  brands?: string[];
  tags?: string[];
  collection?: string;
  minPrice?: number;
  maxPrice?: number;
  minDiscount?: number;
}): Promise<PublishedBookPage | null> {
  const supabase = createSupabasePublicServerClient();
  const searchTerm = normalizeCatalogQuery(query);
  const safePageSize = Math.max(1, Math.min(pageSize, 1000));
  let request = supabase
    .from("products")
    .select(catalogProductSelection, { count: "exact" })
    .eq("product_type", "book")
    .eq("status", "published")
    .eq("is_published", true)
    .is("archived_at", null)
    .not("commerce_mode", "is", null);

  if (searchTerm) {
    const searchFilters = [
      "title",
      "author",
      "publisher",
      "category",
      "description",
    ]
      .map((field) => `${field}.ilike.%${searchTerm}%`)
      .join(",");
    request = request.or(searchFilters);
  }
  if (category) {
    const linkedIds = await getBookCategoryProductIds(supabase, category);
    if (linkedIds === null) {
      request = request.eq("category", category);
    } else {
      const { data: legacyRows } = await supabase
        .from("products")
        .select("id")
        .eq("category", category)
        .limit(1000);
      const ids = [
        ...new Set([
          ...linkedIds,
          ...(legacyRows ?? []).map((row) => row.id as string),
        ]),
      ];
      request = request.in("id", ids.length > 0 ? ids : [emptyUuid]);
    }
  }

  if (authors.length > 0) request = request.in("author", authors.slice(0, 50));
  if (publishers.length > 0) request = request.in("publisher", publishers.slice(0, 50));
  if (languages.length > 0) request = request.in("language", languages.slice(0, 20));
  if (inStock) {
    const { data: stockRows } = await supabase
      .from("public_product_stock")
      .select("product_id")
      .eq("in_stock", true)
      .limit(5000);
    const stockIds = (stockRows ?? []).map((row) => row.product_id as string);
    request = request.in("id", stockIds.length > 0 ? stockIds : [emptyUuid]);
  }
  if (minPrice !== undefined && minPrice >= 0) request = request.gte("price", minPrice);
  if (maxPrice !== undefined && maxPrice > 0) request = request.lte("price", maxPrice);
  if (minDiscount !== undefined && minDiscount > 0) request = request.gte("discount_percent", minDiscount);
  // Brand, tag and collection filters: each resolves to a set of product ids (AND between filters, OR within one).
  const idSets: string[][] = [];
  if (brands.length > 0) idSets.push(await productIdsForEntities(supabase, "brands", "product_brands", "brand_id", brands));
  if (tags.length > 0) idSets.push(await productIdsForEntities(supabase, "tags", "product_tags", "tag_id", tags));
  if (collection) idSets.push(await productIdsForCollection(supabase, collection));
  for (const ids of idSets) request = request.in("id", ids.length > 0 ? ids : [emptyUuid]);

  // Best sellers: rank by units in verified-payment orders. With no sales yet, fall back to newest.
  let salesUnits: Map<string, number> | null = null;
  if (sort === "best-seller") {
    try {
      // Sales totals are private business data. Fetch rankings with the server-only
      // service-role client; never expose the ranking RPC to public API roles.
      const rankingClient = createSupabaseServiceRoleClient();
      const { data: ranked, error: rankingError } = await rankingClient.rpc(
        "best_selling_product_ids",
        { p_limit: 1000 },
      );
      if (rankingError) {
        console.error("Unable to load best-seller rankings.", rankingError);
      } else {
        salesUnits = new Map(
          (ranked ?? []).map((row: { product_id: string; units: number }) => [
            row.product_id,
            Number(row.units),
          ]),
        );
      }
    } catch (error) {
      console.error("Best-seller ranking is unavailable; using newest products.", error);
    }
    request = request.order("created_at", { ascending: false });
  } else if (sort === "newest") {
    request = request.order("created_at", { ascending: false });
  } else if (sort === "price-low" || sort === "price-high") {
    request = request.order("price", { ascending: sort === "price-low", nullsFirst: false });
  } else if (sort === "discount-high" || sort === "discount-low") {
    request = request.order("discount_percent", { ascending: sort === "discount-low" }).order("created_at", { ascending: false });
  } else {
    request = request.order("title", { ascending: sort === "name-asc" });
  }

  const { data, count, error } = await (salesUnits
    ? request.limit(1000)
    : request.range((page - 1) * safePageSize, page * safePageSize - 1));

  if (error) {
    if (isMissingCatalogSchema(error)) {
      console.error(
        "Product-management migration is missing from the configured database.",
        error,
      );
      return null;
    }
    throw new Error("Unable to load the book catalog.", { cause: error });
  }

  if (salesUnits) {
    const units = salesUnits;
    const ordered = [...data].sort((left, right) => (units.get(right.id) ?? 0) - (units.get(left.id) ?? 0));
    const pageRows = ordered.slice((page - 1) * safePageSize, page * safePageSize);
    return { products: await withReviewStats(await withStockFlags(pageRows)), total: ordered.length };
  }

  return { products: await withReviewStats(await withStockFlags(data)), total: count ?? 0 };
}

export type FacetOption = { label: string; value: string };
export type BookFacets = {
  authors: string[];
  publishers: string[];
  languages: string[];
  brands: FacetOption[];
  tags: FacetOption[];
  collections: FacetOption[];
};

async function productIdsForEntities(
  supabase: ReturnType<typeof createSupabasePublicServerClient>,
  table: "brands" | "tags",
  joinTable: "product_brands" | "product_tags",
  fk: "brand_id" | "tag_id",
  slugs: string[],
): Promise<string[]> {
  const { data: entities } = await supabase.from(table).select("id").in("slug", slugs.slice(0, 30)).eq("is_active", true);
  const entityIds = (entities ?? []).map((row) => row.id as string);
  if (entityIds.length === 0) return [];
  const { data: links } = await supabase.from(joinTable).select("product_id").in(fk, entityIds).limit(5000);
  return [...new Set((links ?? []).map((row) => row.product_id as string))];
}

async function productIdsForCollection(
  supabase: ReturnType<typeof createSupabasePublicServerClient>,
  slug: string,
): Promise<string[]> {
  // RLS only exposes published collections inside their schedule window.
  const { data: row } = await supabase.from("collections").select("id, kind, rule").eq("slug", slug).maybeSingle();
  if (!row) return [];
  if (row.kind === "rule") {
    const rule = (row.rule ?? {}) as Record<string, number | string>;
    const items = await getRuleProducts({
      sort: String(rule.sort ?? "newest"),
      limit: Number(rule.limit ?? 12) || 12,
      min_discount: Number(rule.min_discount ?? 0),
      window_days: Number(rule.window_days ?? 0),
    });
    return items.map((item) => item.id);
  }
  const { data: links } = await supabase.from("product_collections").select("product_id").eq("collection_id", row.id).limit(2000);
  return (links ?? []).map((link) => link.product_id as string);
}

/** Distinct authors, publishers and languages of published books, most common first. */
export async function getBookFacets(): Promise<BookFacets> {
  const empty: BookFacets = { authors: [], publishers: [], languages: [], brands: [], tags: [], collections: [] };
  try {
    const supabase = createSupabasePublicServerClient();
    const [brandRows, tagRows, collectionRows] = await Promise.all([
      supabase.from("brands").select("name, slug").eq("is_active", true).order("name").limit(100),
      supabase.from("tags").select("name, slug").eq("is_active", true).order("name").limit(100),
      supabase.from("collections").select("name, slug").order("sort_order").limit(50),
    ]);
    const facetResults = [
      ["Homepage book brand facets query failed.", brandRows.error],
      ["Homepage book tag facets query failed.", tagRows.error],
      ["Homepage book collection facets query failed.", collectionRows.error],
    ] as const;
    let hasFacetError = false;
    for (const [context, error] of facetResults) {
      if (error) {
        hasFacetError = true;
        logSupabaseError(context, error);
      }
    }
    if (hasFacetError) return empty;

    const toOptions = (rows: { data: unknown }): FacetOption[] =>
      ((rows.data ?? []) as Array<{ name: string; slug: string }>).map((row) => ({ label: row.name, value: row.slug }));
    const { data, error } = await supabase
      .from("products")
      .select("author, publisher, language")
      .eq("product_type", "book")
      .eq("status", "published")
      .eq("is_published", true)
      .is("archived_at", null)
      .limit(5000);
    if (error) {
      logSupabaseError("Homepage book product facets query failed.", error);
      return empty;
    }
    if (!data) return empty;

    const rank = (values: unknown[]) => {
      const counts = new Map<string, number>();
      for (const value of values) {
        if (typeof value !== "string") continue;
        const name = value.trim();
        if (name) counts.set(name, (counts.get(name) ?? 0) + 1);
      }
      return [...counts.entries()]
        .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], "bn"))
        .map(([name]) => name);
    };
    return {
      authors: rank(data.map((row) => row.author)),
      publishers: rank(data.map((row) => row.publisher)),
      languages: rank(data.map((row) => row.language)),
      brands: toOptions(brandRows),
      tags: toOptions(tagRows),
      collections: toOptions(collectionRows),
    };
  } catch (error) {
    logSupabaseError("Homepage book facets loader failed.", error);
    return empty;
  }
}

async function getProductCategoryProductIds(
  supabase: ReturnType<typeof createSupabasePublicServerClient>,
  category: string,
): Promise<string[] | null> {
  const { data: categories, error: categoryError } = await supabase
    .from("categories")
    .select("id, parent_id, name")
    .in("category_group", ["products", "electronics"])
    .eq("is_active", true)
    .limit(1000);

  if (categoryError || !categories) return null;
  const categoryIds = collectCategoryIds(categories, category);
  const linkedIds: string[] = [];

  if (categoryIds.length > 0) {
    const { data: links, error: linksError } = await supabase
      .from("product_categories")
      .select("product_id")
      .in("category_id", categoryIds)
      .limit(5000);
    if (linksError || !links) return null;
    linkedIds.push(...links.map((link) => link.product_id as string));
  }

  const { data: legacyRows, error: legacyError } = await supabase
    .from("products")
    .select("id")
    .eq("category", category)
    .limit(1000);
  if (legacyError || !legacyRows) return null;

  return [...new Set([
    ...linkedIds,
    ...legacyRows.map((row) => row.id as string),
  ])];
}

/** Distinct published product authors and publishers from existing product columns. */
export async function getPublishedProductFacets(): Promise<{ authors: string[]; publishers: string[] }> {
  try {
    const supabase = createSupabasePublicServerClient();
    const { data, error } = await supabase
      .from("products")
      .select("author, publisher")
      .neq("product_type", "book")
      .neq("product_type", "course")
      .eq("status", "published")
      .eq("is_published", true)
      .is("archived_at", null)
      .not("commerce_mode", "is", null)
      .limit(5000);
    if (error || !data) return { authors: [], publishers: [] };
    const rank = (values: unknown[]) => {
      const counts = new Map<string, number>();
      for (const value of values) {
        if (typeof value !== "string") continue;
        const name = value.trim();
        if (name) counts.set(name, (counts.get(name) ?? 0) + 1);
      }
      return [...counts.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], "bn")).map(([name]) => name);
    };
    return { authors: rank(data.map((row) => row.author)), publishers: rank(data.map((row) => row.publisher)) };
  } catch {
    return { authors: [], publishers: [] };
  }
}

export async function getPublishedProducts({
  page,
  query,
  category,
  productType,
  sort,
  inStock = false,
  authors = [],
  publishers = [],
}: {
  page: number;
  query: string;
  category?: string;
  productType?: string;
  sort: "name-asc" | "name-desc" | "newest" | "price-low" | "price-high";
  inStock?: boolean;
  authors?: string[];
  publishers?: string[];
}): Promise<PublishedBookPage | null> {
  const supabase = createSupabasePublicServerClient();
  const searchTerm = normalizeCatalogQuery(query);
  let request = supabase
    .from("products")
    .select(catalogProductSelection, { count: "exact" })
    .neq("product_type", "book")
    .neq("product_type", "course")
    .eq("status", "published")
    .eq("is_published", true)
    .is("archived_at", null)
    .not("commerce_mode", "is", null);

  if (productType) {
    request = request.eq("product_type", productType);
  }
  if (searchTerm) {
    const searchFilters = [
      "title",
      "author",
      "publisher",
      "category",
      "description",
    ]
      .map((field) => `${field}.ilike.%${searchTerm}%`)
      .join(",");
    request = request.or(searchFilters);
  }
  if (category) {
    const categoryProductIds = await getProductCategoryProductIds(supabase, category);
    request = categoryProductIds === null
      ? request.eq("category", category)
      : request.in("id", categoryProductIds.length > 0 ? categoryProductIds : [emptyUuid]);
  }
  if (authors.length > 0) request = request.in("author", authors.slice(0, 50));
  if (publishers.length > 0) request = request.in("publisher", publishers.slice(0, 50));
  if (inStock) {
    const { data: stockRows } = await supabase
      .from("public_product_stock")
      .select("product_id")
      .eq("in_stock", true)
      .limit(5000);
    const stockIds = (stockRows ?? []).map((row) => row.product_id as string);
    request = request
      .eq("commerce_mode", "direct")
      .in("id", stockIds.length > 0 ? stockIds : [emptyUuid]);
  }

  const orderedRequest = sort === "newest"
    ? request.order("created_at", { ascending: false })
    : sort === "price-low" || sort === "price-high"
      ? request.order("price", { ascending: sort === "price-low", nullsFirst: false })
      : request.order("title", { ascending: sort === "name-asc" });
  const { data, count, error } = await orderedRequest
    .range((page - 1) * bookPageSize, page * bookPageSize - 1);

  if (error) {
    if (isMissingCatalogSchema(error)) {
      console.error(
        "Product-management migration is missing from the configured database.",
        error,
      );
      return null;
    }
    throw new Error("Unable to load the products catalog.", { cause: error });
  }

  return { products: await withReviewStats(await withStockFlags(data)), total: count ?? 0 };
}

export async function getPublishedProductBySlug(
  slug: string,
): Promise<CatalogProduct | null | undefined> {
  const supabase = createSupabasePublicServerClient();
  const { data, error } = await supabase
    .from("products")
    .select(catalogProductSelection)
    .neq("product_type", "book")
    .neq("product_type", "course")
    .eq("status", "published")
    .eq("is_published", true)
    .is("archived_at", null)
    .not("commerce_mode", "is", null)
    .eq("slug", slug)
    .maybeSingle();

  if (error) {
    if (isMissingCatalogSchema(error)) {
      console.error(
        "Product-management migration is missing from the configured database.",
        error,
      );
      return null;
    }
    throw new Error("Unable to load the requested product.", { cause: error });
  }

  return data ?? undefined;
}

export async function getPublishedProductTypes(): Promise<
  PublishedProductType[] | null
> {
  const supabase = createSupabasePublicServerClient();
  const { data, error } = await supabase
    .from("product_types")
    .select("slug, label")
    .eq("is_active", true)
    .neq("slug", "book")
    .neq("slug", "course")
    .order("label")
    .limit(100);

  if (error) {
    if (isMissingCatalogSchema(error)) {
      console.error(
        "Product-management migration is missing from the configured database.",
        error,
      );
      return null;
    }
    throw new Error("Unable to load public product types.", { cause: error });
  }

  return data;
}

export async function getPublishedProductCategories(): Promise<
  string[] | null
> {
  const supabase = createSupabasePublicServerClient();
  const [categoriesResult, linksResult, productsResult] = await Promise.all([
    supabase
      .from("categories")
      .select("id, parent_id, name, sort_order")
      .in("category_group", ["products", "electronics"])
      .eq("is_active", true)
      .limit(1000),
    supabase.from("product_categories").select("category_id, product_id").limit(5000),
    supabase
      .from("products")
      .select("id, category")
      .neq("product_type", "book")
      .neq("product_type", "course")
      .eq("status", "published")
    .eq("is_published", true)
      .is("archived_at", null)
      .not("commerce_mode", "is", null)
      .limit(5000),
  ]);

  if (!productsResult.data || productsResult.error) {
    if (isMissingCatalogSchema(productsResult.error ?? {})) {
      console.error("Product catalog migration is missing from the configured database.", productsResult.error);
      return null;
    }
    throw new Error("Unable to load product categories.", { cause: productsResult.error });
  }

  const legacyNames = [...new Set(productsResult.data.map(({ category }) => category).filter(Boolean))];
  if (categoriesResult.error || linksResult.error || !categoriesResult.data || !linksResult.data) {
    return legacyNames.sort((a, b) => a.localeCompare(b, "bn"));
  }

  const publishedIds = new Set(productsResult.data.map((row) => row.id as string));
  const publishedLinks = linksResult.data.filter((link) => publishedIds.has(link.product_id));
  const taxonomyNames = rootCategoryCounts(categoriesResult.data, publishedLinks).map(({ name }) => name);
  return taxonomyNames.length > 0 ? taxonomyNames : legacyNames.sort((a, b) => a.localeCompare(b, "bn"));
}

export async function getPublishedBookBySlug(
  slug: string,
): Promise<CatalogProduct | null | undefined> {
  const supabase = createSupabasePublicServerClient();
  const { data, error } = await supabase
    .from("products")
    .select(
      catalogProductSelection,
    )
    .eq("product_type", "book")
    .eq("status", "published")
    .eq("is_published", true)
    .is("archived_at", null)
    .not("commerce_mode", "is", null)
    .eq("slug", slug)
    .maybeSingle();

  if (error) {
    if (isMissingCatalogSchema(error)) {
      console.error(
        "Product-management migration is missing from the configured database.",
        error,
      );
      return null;
    }
    throw new Error("Unable to load the requested book.", { cause: error });
  }

  return data ?? undefined;
}

async function getTaxonomyBookCategoryNames(
  supabase: ReturnType<typeof createSupabasePublicServerClient>,
): Promise<string[]> {
  const [categoriesResult, linksResult, productsResult] = await Promise.all([
    supabase
      .from("categories")
      .select("id, parent_id, name, sort_order")
      .eq("category_group", "books")
      .eq("is_active", true)
      .limit(1000),
    supabase.from("product_categories").select("category_id, product_id").limit(5000),
    supabase
      .from("products")
      .select("id")
      .eq("product_type", "book")
      .eq("status", "published")
      .eq("is_published", true)
      .is("archived_at", null)
      .not("commerce_mode", "is", null)
      .limit(5000),
  ]);

  if (categoriesResult.error) {
    logSupabaseError("Homepage book taxonomy categories query failed.", categoriesResult.error);
  }
  if (linksResult.error) {
    logSupabaseError("Homepage book taxonomy links query failed.", linksResult.error);
  }
  if (productsResult.error) {
    logSupabaseError("Homepage book taxonomy products query failed.", productsResult.error);
  }
  if (
    categoriesResult.error ||
    linksResult.error ||
    productsResult.error ||
    !categoriesResult.data ||
    !linksResult.data ||
    !productsResult.data
  ) {
    return [];
  }

  const publishedIds = new Set(productsResult.data.map((row) => row.id as string));
  const links = linksResult.data.filter((link) => publishedIds.has(link.product_id));
  return rootCategoryCounts(categoriesResult.data, links).map(({ name }) => name);
}

export async function getPublishedBookCategories(): Promise<string[]> {
  try {
    const supabase = createSupabasePublicServerClient();
    const taxonomyNames = await getTaxonomyBookCategoryNames(supabase);
    if (taxonomyNames.length > 0) {
      return taxonomyNames;
    }

    const { data, error } = await supabase
      .from("products")
      .select("category")
      .eq("product_type", "book")
      .eq("status", "published")
      .eq("is_published", true)
      .is("archived_at", null)
      .not("commerce_mode", "is", null)
      .not("category", "is", null)
      .order("category")
      .limit(1000);

    if (error) {
      logSupabaseError("Homepage book categories fallback query failed.", error);
      return [];
    }

    return [...new Set((data ?? []).map(({ category }) => category).filter(Boolean))];
  } catch (error) {
    logSupabaseError("Homepage book categories loader failed.", error);
    return [];
  }
}

export async function getPublishedWishlistProducts(): Promise<
  CatalogProduct[] | null
> {
  const supabase = createSupabasePublicServerClient();
  const { data, error } = await supabase
    .from("products")
    .select(catalogProductSelection)
    .eq("status", "published")
    .eq("is_published", true)
    .is("archived_at", null)
    .not("commerce_mode", "is", null)
    .order("title")
    .limit(1000);

  if (error) {
    if (isMissingCatalogSchema(error)) {
      console.error(
        "Product-management migration is missing from the configured database.",
        error,
      );
      return null;
    }
    throw new Error("Unable to load public products for the wishlist.", {
      cause: error,
    });
  }

  return data;
}

export function toCatalogBook(product: CatalogProduct): Book {
  const category = product.category ?? "";

  return {
    slug: product.slug,
    title: product.title,
    author: product.author ?? "",
    publisher: product.publisher ?? "",
    category,
    categorySlug: getCategorySlug(category),
    price: product.price,
    discountedPrice: null,
    listPrice: product.list_price ?? null,
    edition: product.edition,
    isbn: product.isbn,
    pageCount: product.page_count,
    language: product.language,
    country: product.country,
    weightKg:
      product.weight_kg === null || product.weight_kg === undefined
        ? null
        : Number(product.weight_kg),
    description: product.description,
    cover: "",
    coverAccent: "bg-emerald-800",
    collections: [],
    productId: product.id,
    imageUrl: product.image_url,
    commerceMode: product.commerce_mode,
    inStock: product.in_stock ?? null,
    rating: product.rating_average ?? null,
    ratingCount: product.rating_count ?? null,
  };
}

export async function getPublishedBookSlugs(): Promise<
  { slug: string }[]
> {
  const supabase = createSupabasePublicServerClient();
  const { data, error } = await supabase
    .from("products")
    .select("slug")
    .eq("product_type", "book")
    .eq("status", "published")
    .eq("is_published", true)
    .is("archived_at", null)
    .not("commerce_mode", "is", null)
    .limit(5000);

  if (error) {
    console.error("Unable to load book slugs for the sitemap.", error);
    return [];
  }

  return data ?? [];
}

// ---------------------------------------------------------------------------
// Author / publisher / brand profile pages
// ---------------------------------------------------------------------------

export type CatalogEntityKind = "authors" | "publishers" | "brands";

export type CatalogEntityProfile = {
  id: string;
  kind: CatalogEntityKind;
  name: string;
  slug: string;
  imageUrl: string | null;
  description: string | null;
  websiteUrl: string | null;
  seoTitle: string | null;
  seoDescription: string | null;
};

const entityJunctions: Record<CatalogEntityKind, { table: string; column: string }> = {
  authors: { table: "product_authors", column: "author_id" },
  publishers: { table: "product_publishers", column: "publisher_id" },
  brands: { table: "product_brands", column: "brand_id" },
};

export async function getCatalogEntityBySlug(
  kind: CatalogEntityKind,
  slug: string,
): Promise<CatalogEntityProfile | null> {
  if (!/^[^\s/]{1,160}$/.test(slug)) return null;
  const supabase = createSupabasePublicServerClient();
  const { data, error } = await supabase
    .from(kind)
    .select("*")
    .eq("slug", slug)
    .eq("is_active", true)
    .maybeSingle();
  if (error || !data) return null;
  const row = data as Record<string, string | null>;
  return {
    id: row.id as string,
    kind,
    name: row.name as string,
    slug: row.slug as string,
    imageUrl: row.image_url ?? row.logo_url ?? null,
    description: row.biography ?? row.description ?? null,
    websiteUrl: row.website_url ?? null,
    seoTitle: row.seo_title ?? null,
    seoDescription: row.seo_description ?? null,
  };
}

/** Published products linked to an entity. Each product appears once. */
export async function getEntityProducts(
  kind: CatalogEntityKind,
  entityId: string,
  page: number,
): Promise<PublishedBookPage> {
  const supabase = createSupabasePublicServerClient();
  const junction = entityJunctions[kind];
  const { data: links } = await supabase
    .from(junction.table)
    .select("product_id")
    .eq(junction.column, entityId)
    .limit(2000);
  const ids = [...new Set((links ?? []).map((row) => row.product_id as string))];
  if (ids.length === 0) return { products: [], total: 0 };
  return getPublishedProductsByIds(ids, page);
}

/** Published, non-archived products for a set of ids (deduplicated), newest first. */
export async function getPublishedProductsByIds(
  ids: string[],
  page: number,
  order: string[] = [],
): Promise<PublishedBookPage> {
  const unique = [...new Set(ids)];
  if (unique.length === 0) return { products: [], total: 0 };
  const supabase = createSupabasePublicServerClient();
  const { data, count, error } = await supabase
    .from("products")
    .select(catalogProductSelection, { count: "exact" })
    .in("id", unique)
    .eq("status", "published")
    .eq("is_published", true)
    .is("archived_at", null)
    .not("commerce_mode", "is", null)
    .order("created_at", { ascending: false })
    .range((page - 1) * bookPageSize, page * bookPageSize - 1);
  if (error) throw new Error("Unable to load products.", { cause: error });
  let products = await withReviewStats(await withStockFlags(data as CatalogProduct[]));
  if (order.length > 0) {
    const position = new Map(order.map((id, index) => [id, index]));
    products = [...products].sort((a, b) => (position.get(a.id) ?? 0) - (position.get(b.id) ?? 0));
  }
  return { products, total: count ?? 0 };
}

export const catalogPageSize = bookPageSize;

/** Rule-based collections: newest/discount/price ordering with optional minimum discount and age window. */
export async function getRuleProducts(rule: {
  sort?: string;
  limit?: number;
  min_discount?: number;
  window_days?: number;
}): Promise<CatalogProduct[]> {
  const supabase = createSupabasePublicServerClient();
  let request = supabase
    .from("products")
    .select(catalogProductSelection)
    .eq("status", "published")
    .eq("is_published", true)
    .is("archived_at", null)
    .not("commerce_mode", "is", null)
    .order("created_at", { ascending: false })
    .limit(300);
  if (rule.window_days && rule.window_days > 0) {
    request = request.gte("created_at", new Date(Date.now() - rule.window_days * 86_400_000).toISOString());
  }
  const { data, error } = await request;
  if (error) throw new Error("Unable to load collection products.", { cause: error });
  const discountOf = (p: CatalogProduct) =>
    p.price !== null && p.list_price !== null && p.list_price > p.price
      ? ((p.list_price - p.price) / p.list_price) * 100
      : 0;
  let items = (data ?? []) as CatalogProduct[];
  if (rule.min_discount && rule.min_discount > 0) items = items.filter((p) => discountOf(p) >= (rule.min_discount ?? 0));
  if (rule.sort === "discount-high") items = [...items].sort((a, b) => discountOf(b) - discountOf(a));
  else if (rule.sort === "price-low") items = [...items].sort((a, b) => (a.price ?? Infinity) - (b.price ?? Infinity));
  else if (rule.sort === "price-high") items = [...items].sort((a, b) => (b.price ?? -1) - (a.price ?? -1));
  if (rule.sort === "bestselling") {
    const { data: ranked } = await supabase.rpc("best_selling_product_ids", { p_limit: 1000 });
    const units = new Map<string, number>(
      ((ranked ?? []) as Array<{ product_id: string; units: number }>).map((row): [string, number] => [row.product_id, Number(row.units)]),
    );
    items = [...items].sort((a, b) => (units.get(b.id) ?? 0) - (units.get(a.id) ?? 0));
  }
  items = items.slice(0, Math.min(60, Math.max(1, rule.limit ?? 12)));
  return withReviewStats(await withStockFlags(items));
}
