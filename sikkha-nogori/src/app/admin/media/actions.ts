"use server";

import { revalidatePath } from "next/cache";
import {
  buildMediaReferenceFilter,
  canAssignCover,
  extractRokomariBookIdFromFilename,
  extractRokomariBookIdFromUrl,
  findMediaReferences,
  isSupportedMediaFilename,
  mediaFilenameMatchesSlug,
  productHasCover,
  uniqueMediaFilename,
  validateQuickAssignMappings,
} from "@/lib/media-library.mjs";
import { requirePermission, requirePermissions } from "@/lib/supabase/admin";

const bucketName = "product-images";
const catalogFolder = "catalog";
const storagePageSize = 200;
const storageMaxPages = 10;

type ProductRow = {
  id: string;
  title: string;
  slug: string;
  product_type: string;
  image_url: string | null;
  image_path: string | null;
};

export type MediaProduct = ProductRow & { affiliate_url: string | null };

export type MediaAssignment = {
  productId: string;
  fileName: string;
  matchType: "slug" | "quick" | "id";
  replaceExisting: boolean;
};

function isUuid(value: unknown): value is string {
  return (
    typeof value === "string" &&
    /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
      value,
    )
  );
}

function revalidateCatalogImages() {
  revalidatePath("/admin/media");
  revalidatePath("/admin/products");
  revalidatePath("/books");
  revalidatePath("/books/[slug]", "page");
  revalidatePath("/courses");
  revalidatePath("/courses/[slug]", "page");
}

async function loadProducts(supabase: Awaited<ReturnType<typeof requirePermission>>["supabase"]) {
  const products: ProductRow[] = [];
  for (let offset = 0; ; offset += 1000) {
    const { data, error } = await supabase
      .from("products")
      .select("id,title,slug,product_type,image_url,image_path")
      .order("id")
      .range(offset, offset + 999);
    if (error) throw new Error("Unable to load catalog products.", { cause: error });
    const batch = (data ?? []) as ProductRow[];
    products.push(...batch);
    if (batch.length < 1000) return products;
  }
}

async function loadRokomariLinks(
  supabase: Awaited<ReturnType<typeof requirePermission>>["supabase"],
  productIds?: string[],
) {
  const links: Array<{ product_id: string; url: string }> = [];
  for (let offset = 0; ; offset += 1000) {
    let query = supabase
      .from("affiliate_links")
      .select("product_id,url")
      .eq("partner", "rokomari")
      .eq("is_active", true)
      .is("deleted_at", null)
      .order("created_at", { ascending: false });
    if (productIds) query = query.in("product_id", productIds);
    const { data, error } = await query.range(offset, offset + 999);
    if (error) {
      throw new Error("Unable to load affiliate URLs for catalog matching.", {
        cause: error,
      });
    }
    const batch = data ?? [];
    links.push(...batch);
    if (batch.length < 1000) return links;
  }
}

async function listCatalogFiles(supabase: Awaited<ReturnType<typeof requirePermission>>["supabase"]) {
  const files = new Map<string, { name: string; metadata?: { mimetype?: string | null; size?: number } | null }>();
  for (let page = 0; page < storageMaxPages; page += 1) {
    const { data, error } = await supabase.storage.from(bucketName).list(catalogFolder, {
      limit: storagePageSize,
      offset: page * storagePageSize,
      sortBy: { column: "created_at", order: "desc" },
    });
    if (error) throw new Error("Unable to verify catalog media.", { cause: error });
    const batch = data ?? [];
    for (const file of batch) {
      if (file.name && !file.name.endsWith("/")) {
        files.set(file.name, { name: file.name, metadata: file.metadata });
      }
    }
    if (batch.length < storagePageSize) break;
  }
  return files;
}

async function findProductReferences(
  supabase: Awaited<ReturnType<typeof requirePermission>>["supabase"],
  fileName: string,
) {
  const filter = buildMediaReferenceFilter(fileName);
  let products: ProductRow[];
  if (!filter) {
    products = await loadProducts(supabase);
  } else {
    const candidates: ProductRow[] = [];
    for (let offset = 0; ; offset += 1000) {
      const { data, error } = await supabase
        .from("products")
        .select("id,title,slug,product_type,image_url,image_path")
        .or(filter)
        .order("id")
        .range(offset, offset + 999);
      if (error) {
        throw new Error("Unable to verify catalog image references.", {
          cause: error,
        });
      }
      const batch = (data ?? []) as ProductRow[];
      candidates.push(...batch);
      if (batch.length < 1000) break;
    }
    products = candidates;
  }
  return findMediaReferences(products, fileName);
}

export async function loadMediaProducts(): Promise<MediaProduct[]> {
  const { supabase } = await requirePermission("manage_products", "/admin/media");
  const [products, links] = await Promise.all([
    loadProducts(supabase),
    loadRokomariLinks(supabase),
  ]);
  const affiliateUrls = new Map<string, string>();
  for (const link of links) {
    if (!affiliateUrls.has(link.product_id)) affiliateUrls.set(link.product_id, link.url);
  }
  return products.map((product) => ({
    ...product,
    affiliate_url: affiliateUrls.get(product.id) ?? null,
  }));
}

export async function applyMediaImageAssignments(entries: MediaAssignment[]) {
  const { supabase } = await requirePermission("manage_products", "/admin/media");
  if (!Array.isArray(entries) || entries.length === 0 || entries.length > 500) {
    throw new Error("Select between 1 and 500 image assignments.");
  }
  const validEntries = entries as MediaAssignment[];
  const seenFiles = new Set<string>();
  const seenProducts = new Set<string>();
  for (const entry of validEntries) {
    if (
      !entry ||
      !isUuid(entry.productId) ||
      !isSupportedMediaFilename(entry.fileName) ||
      !["slug", "quick", "id"].includes(entry.matchType) ||
      typeof entry.replaceExisting !== "boolean" ||
      seenFiles.has(entry.fileName) ||
      seenProducts.has(entry.productId)
    ) {
      throw new Error("The selected image assignment is invalid or duplicated.");
    }
    seenFiles.add(entry.fileName);
    seenProducts.add(entry.productId);
  }

  const productIds = validEntries.map(({ productId }) => productId);
  const [{ data: productsData, error: productsError }, files, links] =
    await Promise.all([
      supabase
        .from("products")
        .select("id,title,slug,product_type,image_url,image_path")
        .in("id", productIds),
      listCatalogFiles(supabase),
      loadRokomariLinks(supabase, productIds),
    ]);
  if (productsError) {
    throw new Error("Unable to verify the selected products.", { cause: productsError });
  }
  const products = (productsData ?? []) as ProductRow[];
  const productsById = new Map(products.map((product) => [product.id, product]));
  const quickMappings = validEntries
    .filter(({ matchType }) => matchType === "quick")
    .map(({ productId, fileName }) => ({ productId, fileName }));
  const quickValidation = validateQuickAssignMappings(quickMappings, products);
  if (!quickValidation.valid) {
    throw new Error("Quick Assign must target unique, coverless books.");
  }
  const rokomariIds = new Map<string, Set<string>>();
  for (const link of links) {
    const id = extractRokomariBookIdFromUrl(link.url);
    if (!id) continue;
    const ids = rokomariIds.get(link.product_id) ?? new Set<string>();
    ids.add(id);
    rokomariIds.set(link.product_id, ids);
  }
  for (const entry of validEntries) {
    const product = productsById.get(entry.productId);
    const file = files.get(entry.fileName);
    if (
      !product ||
      !file ||
      (file.metadata?.mimetype != null &&
        !["image/jpeg", "image/png", "image/webp"].includes(file.metadata.mimetype)) ||
      !isSupportedMediaFilename(file.name)
    ) {
      throw new Error("A selected product or catalog image is no longer available.");
    }
    if (entry.matchType === "slug" && !mediaFilenameMatchesSlug(entry.fileName, product.slug)) {
      throw new Error("A slug-matched image does not exactly match its product slug.");
    }
    if (entry.matchType === "quick" && product.product_type !== "book") {
      throw new Error("Quick Assign is only available for books.");
    }
    if (entry.matchType === "id") {
      const fileId = extractRokomariBookIdFromFilename(entry.fileName);
      if (
        product.product_type !== "book" ||
        !fileId ||
        !rokomariIds.get(product.id)?.has(fileId)
      ) {
        throw new Error("The Rokomari book ID does not match the selected book.");
      }
    }
    if (entry.matchType === "quick" && productHasCover(product)) {
      throw new Error("Quick Assign cannot replace an existing cover.");
    }
    if (!canAssignCover(product, entry.replaceExisting)) {
      throw new Error("Select the explicit replace option before overwriting a cover.");
    }
  }

  const results: Array<{ fileName: string; productId: string; status: "updated" | "skipped" | "error" }> = [];
  for (const entry of validEntries) {
    const product = productsById.get(entry.productId)!;
    const imageUrl = supabase.storage
      .from(bucketName)
      .getPublicUrl(`${catalogFolder}/${entry.fileName}`).data.publicUrl;
    let query = supabase
      .from("products")
      .update({ image_url: imageUrl })
      .eq("id", entry.productId);
    if (!entry.replaceExisting) {
      query = query
        .or("image_url.is.null,image_url.eq.")
        .or("image_path.is.null,image_path.eq.");
    }
    const { data, error } = await query.select("id").maybeSingle();
    results.push({
      fileName: entry.fileName,
      productId: entry.productId,
      status: error ? "error" : data ? "updated" : productHasCover(product) ? "skipped" : "error",
    });
  }
  if (results.some(({ status }) => status === "updated")) revalidateCatalogImages();
  return results;
}

export async function copyMediaToMissingBook(productId: string, sourceName: string) {
  const { supabase } = await requirePermission("manage_products", "/admin/media");
  await requirePermission("manage_media", "/admin/media");
  if (!isUuid(productId) || !isSupportedMediaFilename(sourceName)) {
    throw new Error("Choose a supported catalog image and book.");
  }
  const { data: productData, error: productError } = await supabase
    .from("products")
    .select("id,title,slug,product_type,image_url,image_path")
    .eq("id", productId)
    .maybeSingle();
  if (productError) throw new Error("Unable to verify the selected book.", { cause: productError });
  const product = productData as ProductRow | null;
  if (!product || product.product_type !== "book" || productHasCover(product)) {
    throw new Error("The selected book is unavailable or already has a cover.");
  }

  const files = await listCatalogFiles(supabase);
  const source = files.get(sourceName);
  if (
    !source ||
    (source.metadata?.size !== undefined && source.metadata.size > 5 * 1024 * 1024) ||
    (source.metadata?.mimetype != null &&
      !["image/jpeg", "image/png", "image/webp"].includes(source.metadata.mimetype)) ||
    !isSupportedMediaFilename(source.name)
  ) {
    throw new Error("The selected catalog image is no longer available.");
  }
  const sourceExtension = sourceName.split(".").pop()?.toLowerCase() ?? "";
  const sourcePath = `${catalogFolder}/${sourceName}`;
  const existingNames = [...files.keys()];
  let destinationName = uniqueMediaFilename(product.slug, sourceExtension, existingNames);
  let copied = false;
  for (let attempt = 0; attempt < 20; attempt += 1) {
    const { error } = await supabase.storage.from(bucketName).copy(
      sourcePath,
      `${catalogFolder}/${destinationName}`,
    );
    if (!error) {
      copied = true;
      break;
    }
    const statusCode = "statusCode" in error ? String(error.statusCode) : "";
    if (statusCode !== "409" && statusCode !== "Duplicate") {
      throw new Error("Unable to copy the selected image for this book.", { cause: error });
    }
    existingNames.push(destinationName);
    destinationName = uniqueMediaFilename(product.slug, sourceExtension, existingNames);
  }
  if (!copied) throw new Error("Unable to find an unused catalog filename for this book.");

  const imageUrl = supabase.storage
    .from(bucketName)
    .getPublicUrl(`${catalogFolder}/${destinationName}`).data.publicUrl;
  const { data: updated, error: updateError } = await supabase
    .from("products")
    .update({ image_url: imageUrl })
    .eq("id", productId)
    .or("image_url.is.null,image_url.eq.")
    .or("image_path.is.null,image_path.eq.")
    .select("id")
    .maybeSingle();
  if (updateError) {
    throw new Error("The image was copied, but the book cover could not be updated.", {
      cause: updateError,
    });
  }
  if (!updated) {
    throw new Error("The image was copied, but this book now has a cover.");
  }
  revalidateCatalogImages();
  return { fileName: destinationName, imageUrl };
}

export async function prepareMissingBookWebpUpload(productId: string) {
  const { supabase } = await requirePermission("manage_products", "/admin/media");
  await requirePermission("manage_media", "/admin/media");
  if (!isUuid(productId)) throw new Error("Choose a valid book.");
  const { data, error } = await supabase
    .from("products")
    .select("id,slug,product_type,image_url,image_path")
    .eq("id", productId)
    .maybeSingle();
  if (error) throw new Error("Unable to verify the selected book.", { cause: error });
  const product = data as Pick<ProductRow, "id" | "slug" | "product_type" | "image_url" | "image_path"> | null;
  if (!product || product.product_type !== "book" || productHasCover(product)) {
    throw new Error("The selected book is unavailable or already has a cover.");
  }
  const files = await listCatalogFiles(supabase);
  const fileName = uniqueMediaFilename(product.slug, "webp", [...files.keys()]);
  const { data: signedUpload, error: signedError } = await supabase.storage
    .from(bucketName)
    .createSignedUploadUrl(`${catalogFolder}/${fileName}`, { upsert: false });
  if (signedError) {
    throw new Error("Unable to prepare a new catalog image upload.", { cause: signedError });
  }
  return { fileName, signedUrl: signedUpload.signedUrl };
}

export async function setMissingBookWebpCover(productId: string, fileName: string) {
  const { supabase } = await requirePermission("manage_products", "/admin/media");
  if (!isUuid(productId) || !isSupportedMediaFilename(fileName) || !fileName.endsWith(".webp")) {
    throw new Error("Choose a valid WebP upload and book.");
  }
  const [{ data: productData, error: productError }, files] = await Promise.all([
    supabase
      .from("products")
      .select("id,slug,product_type,image_url,image_path")
      .eq("id", productId)
      .maybeSingle(),
    listCatalogFiles(supabase),
  ]);
  if (productError) throw new Error("Unable to verify the selected book.", { cause: productError });
  const product = productData as ProductRow | null;
  const file = files.get(fileName);
  if (!product || product.product_type !== "book" || productHasCover(product)) {
    throw new Error("The selected book is unavailable or already has a cover.");
  }
  if (!file || file.metadata?.mimetype !== "image/webp") {
    throw new Error("The WebP upload is not available in the catalog.");
  }
  const imageUrl = supabase.storage
    .from(bucketName)
    .getPublicUrl(`${catalogFolder}/${fileName}`).data.publicUrl;
  const { data: updated, error: updateError } = await supabase
    .from("products")
    .update({ image_url: imageUrl })
    .eq("id", productId)
    .or("image_url.is.null,image_url.eq.")
    .or("image_path.is.null,image_path.eq.")
    .select("id")
    .maybeSingle();
  if (updateError) throw new Error("Unable to set the uploaded WebP cover.", { cause: updateError });
  if (!updated) throw new Error("This book now has a cover; the uploaded image was left unchanged.");
  revalidateCatalogImages();
  return { fileName, imageUrl };
}

export async function inspectMediaFileUsage(fileName: string) {
  const { supabase } = await requirePermissions(
    ["manage_products", "manage_media"],
    "/admin/media",
  );
  if (!isSupportedMediaFilename(fileName)) throw new Error("Choose a valid catalog image.");
  const files = await listCatalogFiles(supabase);
  const file = files.get(fileName);
  if (
    !file ||
    (file.metadata?.mimetype != null &&
      !["image/jpeg", "image/png", "image/webp"].includes(file.metadata.mimetype)) ||
    !isSupportedMediaFilename(file.name)
  ) {
    throw new Error("This catalog image is no longer available.");
  }
  return findProductReferences(supabase, fileName);
}

export async function deleteMediaFile(
  fileName: string,
  confirmed: boolean,
  expectedProductIds: string[],
) {
  const { supabase } = await requirePermissions(
    ["manage_products", "manage_media"],
    "/admin/media",
  );
  if (
    !isSupportedMediaFilename(fileName) ||
    confirmed !== true ||
    !Array.isArray(expectedProductIds) ||
    expectedProductIds.some((id) => !isUuid(id)) ||
    new Set(expectedProductIds).size !== expectedProductIds.length
  ) {
    throw new Error("Confirm the catalog image deletion.");
  }
  const files = await listCatalogFiles(supabase);
  const file = files.get(fileName);
  if (
    !file ||
    (file.metadata?.mimetype != null &&
      !["image/jpeg", "image/png", "image/webp"].includes(file.metadata.mimetype)) ||
    !isSupportedMediaFilename(file.name)
  ) {
    throw new Error("This catalog image is no longer available.");
  }
  const references = await findProductReferences(supabase, fileName);
  const liveProductIds = references.map(({ id }) => id).sort();
  const confirmedProductIds = [...expectedProductIds].sort();
  if (
    liveProductIds.length !== confirmedProductIds.length ||
    liveProductIds.some((id, index) => id !== confirmedProductIds[index])
  ) {
    throw new Error(
      "ছবিটির পণ্য-ব্যবহার বদলেছে। তালিকা রিফ্রেশ করে নতুন করে যাচাই ও Confirm করুন।",
    );
  }
  const { error } = await supabase.storage
    .from(bucketName)
    .remove([`${catalogFolder}/${fileName}`]);
  if (error) throw new Error("Unable to delete the catalog image.", { cause: error });
  revalidateCatalogImages();
  return true;
}
