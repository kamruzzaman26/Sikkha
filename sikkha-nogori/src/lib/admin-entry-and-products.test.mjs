import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import test from "node:test";

const root = new URL("../", import.meta.url).pathname;
const read = (path) => readFile(join(root, path), "utf8");

test("admin entry routes report-capable admins to dashboard and product editors to products", async () => {
  const page = await read("app/admin/page.tsx");
  assert.ok(page.includes('p_permission: "view_reports"'));
  assert.ok(page.includes('p_permission: "manage_products"'));
  assert.ok(page.includes('supabase.rpc("is_admin")'));
  assert.ok(page.includes('redirect(`/admin/dashboard${suffix}`)'));
  assert.ok(page.includes('redirect(`/admin/products${suffix}`)'));
  assert.ok(page.includes("<Suspense"));
});

test("admin entry redirects missing sessions instead of throwing an auth error", async () => {
  const page = await read("app/admin/page.tsx");
  const authErrors = await read("lib/supabase/auth-errors.ts");
  assert.ok(page.includes('import { isNoActiveSessionError } from "@/lib/supabase/auth-errors"'));
  assert.match(page, /if \(userError && !isNoActiveSessionError\(userError\)\) \{\s*throw new Error\("Unable to verify the signed-in user\."/);
  assert.ok(authErrors.includes('error.name === "AuthSessionMissingError"'));
  assert.ok(page.includes('if (!user) return redirect("/admin/login")'));
});

test("products route retains permission and Suspense boundaries with a compact horizontal table", async () => {
  const page = await read("app/admin/products/page.tsx");
  assert.ok(page.includes('requirePermission("manage_products")'));
  assert.ok(page.includes("<Suspense"));
  assert.ok(page.includes('overflow-x-auto rounded-xl border border-slate-200 bg-white'));
  assert.ok(page.includes("min-w-[760px] table-fixed"));
  assert.ok(page.includes("AdminProductEditDialog"));
  assert.ok(!page.includes('break-all font-mono text-xs text-slate-500">{product.slug}</p>'));
});

test("product editing drawer includes cover upload, slug field, and affiliate URL editor", async () => {
  const page = await read("app/admin/products/page.tsx");
  const dialog = await read("components/admin-product-edit-dialog.tsx");
  assert.ok(page.includes("ProductImageUpload"));
  assert.ok(page.includes("name=\"slug\""));
  assert.ok(page.includes("action={saveAffiliateLink}"));
  assert.ok(page.includes('defaultValue={affiliateLink?.url ?? ""}'));
  assert.ok(dialog.includes('role="dialog"'));
  assert.ok(dialog.includes("overflow-y-auto"));
});

test("admin navigation and affiliate mutations target the products route with permission checks", async () => {
  const nav = await read("lib/admin-nav.ts");
  const actions = await read("app/admin/actions.ts");
  assert.ok(nav.includes('label: "Products", icon: "products", href: "/admin/products"'));
  assert.ok(actions.includes('export async function saveAffiliateLink(formData: FormData) {\n  const { supabase } = await requirePermission("manage_products");'));
  assert.ok(actions.includes('redirect(`/admin/products?status=${status}`)'));
});
