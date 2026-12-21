const SUPPORTED_IMAGE_EXTENSION = /\.(jpe?g|png|webp)$/i;

export function sanitizeMediaFilename(filename) {
  const basename = String(filename).split(/[\\/]/).pop() ?? "";
  const withoutExtension = basename.replace(/\.[^.]+$/, "");
  const slug = withoutExtension
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 120)
    .replace(/-+$/g, "");
  return slug || "image";
}

export function isSupportedMediaFilename(filename) {
  return (
    typeof filename === "string" &&
    filename.length > 0 &&
    filename.length <= 180 &&
    !filename.startsWith(".") &&
    !filename.includes("/") &&
    !filename.includes("\\") &&
    !/[\u0000-\u001f]/.test(filename) &&
    SUPPORTED_IMAGE_EXTENSION.test(filename)
  );
}

export function buildMediaReferenceFilter(fileName) {
  if (!isSupportedMediaFilename(fileName)) return null;

  let encodedFileName;
  try {
    encodedFileName = encodeURIComponent(fileName);
  } catch {
    return null;
  }

  const fileNames = [...new Set([fileName, encodedFileName])];
  const clauses = fileNames.flatMap((name) => {
    const escaped = name.replace(/[\\%_*"]/g, "\\$&");
    const pattern = `"%${escaped}%"`;
    return [
      `image_url.ilike.${pattern}`,
      `image_path.ilike.${pattern}`,
    ];
  });
  return clauses.join(",");
}

export function mediaPathReferences(value, fileName) {
  if (!value) return false;
  const storagePath = `catalog/${fileName}`;
  if (value === storagePath || value === `product-images/${storagePath}`) return true;
  if (value.endsWith(`/product-images/${storagePath}`)) return true;
  try {
    const pathname = decodeURIComponent(new URL(value).pathname);
    return pathname.endsWith(`/product-images/${storagePath}`);
  } catch {
    return false;
  }
}

/**
 * @param {Array<{id: string, title: string, slug: string, product_type: string, image_url?: string | null, image_path?: string | null}>} products
 * @param {string} fileName
 * @returns {Array<{id: string, title: string, slug: string, product_type: string}>}
 */
export function findMediaReferences(products, fileName) {
  return products
    .filter(
      (product) =>
        mediaPathReferences(product.image_url, fileName) ||
        mediaPathReferences(product.image_path, fileName),
    )
    .map(({ id, title, slug, product_type }) => ({ id, title, slug, product_type }));
}

export function mediaFilenameMatchesSlug(filename, slug) {
  if (!isSupportedMediaFilename(filename) || typeof slug !== "string") return false;
  const stem = filename.replace(SUPPORTED_IMAGE_EXTENSION, "");
  return stem.toLowerCase() === slug.toLowerCase();
}

export function uniqueMediaFilename(base, extension, existingNames) {
  const safeBase = sanitizeMediaFilename(base);
  const safeExtension = String(extension).replace(/^\./, "").toLowerCase();
  if (!/^(?:jpe?g|png|webp)$/.test(safeExtension)) {
    throw new Error("Unsupported image extension.");
  }
  const existing = new Set(existingNames.map((name) => name.toLowerCase()));
  let suffix = 1;
  while (true) {
    const name = `${safeBase}${suffix === 1 ? "" : `-${suffix}`}.${safeExtension}`;
    if (!existing.has(name.toLowerCase())) return name;
    suffix += 1;
  }
}

export function extractRokomariBookIdFromFilename(filename) {
  if (typeof filename !== "string") return null;
  return filename.match(/(?<!\d)\d{5,7}(?!\d)/)?.[0] ?? null;
}

export function extractRokomariBookIdFromUrl(value) {
  if (typeof value !== "string") return null;
  try {
    const url = new URL(value);
    if (url.hostname !== "rokomari.com" && !url.hostname.endsWith(".rokomari.com")) {
      return null;
    }
    return url.pathname.match(/\/book\/(\d{5,7})(?:\/|$)/)?.[1] ?? null;
  } catch {
    return null;
  }
}

export function productHasCover(product) {
  return Boolean(product?.image_url || product?.image_path);
}

export function canAssignCover(product, replaceExisting = false) {
  return !productHasCover(product) || replaceExisting;
}

export function validateQuickAssignMappings(mappings, products) {
  if (!Array.isArray(mappings) || !Array.isArray(products)) {
    return { valid: false, reason: "invalid-input" };
  }
  const assignedFiles = new Set();
  const assignedProducts = new Set();
  const productsById = new Map(products.map((product) => [product.id, product]));

  for (const mapping of mappings) {
    if (
      !mapping ||
      typeof mapping.fileName !== "string" ||
      !isSupportedMediaFilename(mapping.fileName) ||
      typeof mapping.productId !== "string"
    ) {
      return { valid: false, reason: "invalid-mapping" };
    }
    if (assignedFiles.has(mapping.fileName)) {
      return { valid: false, reason: "duplicate-file" };
    }
    assignedFiles.add(mapping.fileName);

    const product = productsById.get(mapping.productId);
    if (!product || product.product_type !== "book") {
      return { valid: false, reason: "invalid-product" };
    }
    if (productHasCover(product)) {
      return { valid: false, reason: "product-already-covered" };
    }
    if (assignedProducts.has(product.id)) {
      return { valid: false, reason: "duplicate-product" };
    }
    assignedProducts.add(product.id);
  }
  return { valid: true };
}

export function validateUniqueMediaAssignments(assignments) {
  if (!Array.isArray(assignments)) return { valid: false, reason: "invalid-input" };
  const fileNames = new Set();
  const productIds = new Set();

  for (const assignment of assignments) {
    if (
      !assignment ||
      typeof assignment.fileName !== "string" ||
      !isSupportedMediaFilename(assignment.fileName) ||
      typeof assignment.productId !== "string" ||
      assignment.productId.length === 0
    ) {
      return { valid: false, reason: "invalid-assignment" };
    }
    if (fileNames.has(assignment.fileName)) {
      return { valid: false, reason: "duplicate-file" };
    }
    if (productIds.has(assignment.productId)) {
      return { valid: false, reason: "duplicate-product" };
    }
    fileNames.add(assignment.fileName);
    productIds.add(assignment.productId);
  }
  return { valid: true };
}
