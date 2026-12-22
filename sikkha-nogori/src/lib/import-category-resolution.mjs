const SEPARATOR = " › ";

/** Mirrors private.admin_import_catalog_products: product type decides the category group. */
export function categoryGroupForProductType(productType) {
  if (productType === "book") return "books";
  if (productType === "course") return "courses";
  if (productType === "electronics") return "electronics";
  return "products";
}

/** Collapses whitespace and tidies the › separator so "A›B" and "A  ›  B" compare equal. */
export function normalizeCategoryText(value) {
  return String(value ?? "")
    .normalize("NFC")
    .split(/\s*›\s*/u)
    .map((part) => part.trim().replace(/\s+/gu, " "))
    .filter(Boolean)
    .join(SEPARATOR);
}

/**
 * Builds, per category group, the full root-to-leaf paths of categories whose whole
 * ancestor chain is active (the same rule the import RPC applies).
 * @param {Array<{id:string,parent_id:string|null,name:string,category_group:string,is_active:boolean}>} categories
 * @returns {Map<string,string[]>}
 */
export function buildCategoryPathIndex(categories) {
  const byParent = new Map();
  for (const category of categories) {
    if (!category.is_active) continue;
    const key = category.parent_id ?? "";
    if (!byParent.has(key)) byParent.set(key, []);
    byParent.get(key).push(category);
  }
  const index = new Map();
  const walk = (parentId, group, prefix) => {
    for (const category of byParent.get(parentId ?? "") ?? []) {
      if (category.category_group !== group) continue;
      const name = String(category.name ?? "").trim();
      const path = prefix ? `${prefix}${SEPARATOR}${name}` : name;
      if (!index.has(group)) index.set(group, []);
      index.get(group).push(path);
      walk(category.id, group, path);
    }
  };
  const groups = new Set((byParent.get("") ?? []).map((root) => root.category_group));
  for (const group of groups) walk(null, group, "");
  return index;
}

/**
 * Resolves what the CSV wrote (a full path, a trailing part of a path, or just the
 * leaf name) to exactly one live category path.
 */
export function resolveCategory(index, group, value) {
  const wanted = normalizeCategoryText(value);
  const paths = index.get(group) ?? [];
  if (!wanted) return { status: "missing", input: String(value ?? "") };
  const exact = paths.find((path) => normalizeCategoryText(path) === wanted);
  if (exact) return { status: "exact", path: exact };
  const matches = paths.filter((path) => normalizeCategoryText(path).endsWith(`${SEPARATOR}${wanted}`));
  if (matches.length === 1) return { status: "resolved", path: matches[0] };
  if (matches.length > 1) return { status: "ambiguous", input: wanted, candidates: matches };
  return { status: "missing", input: wanted };
}

/**
 * Resolves a row's category_paths and primary_category; returns Bengali reasons for problems.
 * With `allowCreate`, unknown names are not errors: they are returned in `missing` (as the
 * path to create) and kept in `categories` so the caller can create them first.
 */
export function resolveRowCategories(index, productType, categories, primaryCategory, { allowCreate = false } = {}) {
  const group = categoryGroupForProductType(productType);
  const reasons = [];
  const resolved = [];
  const missing = [];
  for (const name of categories) {
    const result = resolveCategory(index, group, name);
    if (result.status === "exact" || result.status === "resolved") resolved.push(result.path);
    else if (result.status === "ambiguous") reasons.push(`Category "${result.input}" একাধিক জায়গায় আছে, পুরো পথ লিখুন: ${result.candidates.join("; ")}।`);
    else if (allowCreate && result.input) {
      resolved.push(result.input);
      missing.push(result.input);
    } else reasons.push(`Category "${result.input}" পাওয়া যায়নি। Catalog Entities-এ আগে যোগ করুন (পণ্যের ধরন অনুযায়ী গ্রুপ: ${group})।`);
  }
  let primary = primaryCategory;
  if (!reasons.length && primaryCategory) {
    const result = resolveCategory(index, group, primaryCategory);
    const candidate = result.status === "exact" || result.status === "resolved" ? result.path
      : allowCreate && result.status === "missing" ? result.input : null;
    if (candidate && resolved.includes(candidate)) primary = candidate;
    else reasons.push("primary_category অবশ্যই category_paths-এর একটি হতে হবে।");
  }
  return { categories: resolved, primaryCategory: primary, reasons, missing };
}

/**
 * Plans which categories must be created for the given paths in one group. Parents are
 * created before children; a path that runs through an inactive category is a conflict.
 * @returns {{steps: Array<{group:string,path:string,name:string,parentPath:string|null,parentId:string|null}>, conflicts: Array<{path:string,name:string}>}}
 */
export function planMissingCategories(categories, group, paths) {
  const children = new Map();
  for (const category of categories) {
    if (category.category_group !== group) continue;
    const key = `${category.parent_id ?? ""}\u0000${String(category.name ?? "").trim()}`;
    if (!children.has(key)) children.set(key, category);
  }
  const steps = new Map();
  const conflicts = [];
  for (const rawPath of paths) {
    const segments = normalizeCategoryText(rawPath).split(SEPARATOR).filter(Boolean);
    let parentId = null; // id of the last category that already exists
    let parentPath = null; // path of the last category this plan will create
    let accumulated = "";
    for (const name of segments) {
      accumulated = accumulated ? `${accumulated}${SEPARATOR}${name}` : name;
      if (parentPath === null) {
        const existing = children.get(`${parentId ?? ""}\u0000${name}`);
        if (existing) {
          if (!existing.is_active) {
            conflicts.push({ path: rawPath, name });
            break;
          }
          parentId = existing.id;
          continue;
        }
      }
      if (!steps.has(accumulated)) steps.set(accumulated, { group, path: accumulated, name, parentPath, parentId: parentPath === null ? parentId : null });
      parentPath = accumulated;
    }
  }
  const ordered = [...steps.values()].sort((a, b) => a.path.split(SEPARATOR).length - b.path.split(SEPARATOR).length);
  return { steps: ordered, conflicts };
}

/** Deterministic, valid slug for an auto-created category. */
export function autoCategorySlug(group, digestHex) {
  return `cat-${group}-${digestHex.slice(0, 16)}`;
}
