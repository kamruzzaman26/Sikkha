import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import path from "node:path";

const here = path.dirname(fileURLToPath(import.meta.url));
const migrationPath = path.resolve(
  here,
  "../../../../supabase/migrations/20261213210000_staff_role_admin_sync_and_products_rls.sql",
);
const [admin, migration] = await Promise.all([
  readFile(path.join(here, "admin.ts"), "utf8"),
  readFile(migrationPath, "utf8"),
]);

test("granted staff permissions are checked concurrently without legacy is_admin gate", () => {
  assert.match(admin, /rpc\(\s*"has_permission"/);
  assert.match(
    admin,
    /const permissionResults = await Promise\.all\([\s\S]*?permissions\.map\(\(permission\) =>[\s\S]*?supabase\.rpc\("has_permission"/,
  );
  assert.match(
    admin,
    /if \(permissionResults\.every\(\(\{ data \}\) => data === true\)\)[\s\S]*?return \{ supabase, role: staff\?\.staff_role \?\? "admin" \};/,
  );
});

test("missing staff row requires authoritative is_admin verification", () => {
  assert.match(
    admin,
    /if \(!staff\)[\s\S]*?verifyCurrentUserIsAdmin\(supabase\)[\s\S]*?isLegacyAdmin && !permissions\.includes\("manage_users"\)/,
  );
  assert.doesNotMatch(admin, /if \(!staff && permission !== "manage_users"\)\s*\{\s*return context/);
});

test("migration serializes transitions and protects the last Super Admin", () => {
  assert.ok(migration.includes("pg_catalog.pg_advisory_xact_lock(1947280432, 934156)"));
  assert.match(migration, /where sr\.staff_role = 'super_admin'\s*for update/i);
  assert.ok(migration.includes("v_super_admin_count <= 1"));
});

test("migration syncs compatibility admin role and audits old/new role", () => {
  assert.match(migration, /insert into public\.user_roles \(user_id, role\)[\s\S]*?on conflict \(user_id\) do update\s*set role = 'admin'::public\.app_role/i);
  assert.match(migration, /set role = 'user'::public\.app_role[\s\S]*?role = 'admin'::public\.app_role/i);
  assert.ok(migration.includes("jsonb_build_object('old_role', v_old_role, 'new_role', p_role)"));
});

test("migration drops all six legacy products policies and creates two replacements", () => {
  const oldPolicies = [
    "Admin manages products",
    "Admins can create products",
    "Admins can read products",
    "Admins can update products",
    "Public can resolve products with active affiliate links",
    "Restrict products to published rows or admins",
  ];
  for (const name of oldPolicies) {
    assert.ok(migration.includes('drop policy if exists "' + name + '" on public.products;'));
  }
  assert.ok(migration.includes('create policy "Public can read published products"'));
  assert.ok(migration.includes('create policy "Staff with manage_products can manage products"'));
  assert.ok(migration.includes("public.has_permission('manage_products')"));
});

test("caller Super Admin authorization is rechecked only after serialization locks", () => {
  const advisory = migration.indexOf("pg_catalog.pg_advisory_xact_lock(1947280432, 934156)");
  const rowLock = migration.indexOf("for update;", advisory);
  const authorization = migration.indexOf("where sr.user_id = caller and sr.staff_role = 'super_admin'");
  assert.ok(advisory >= 0 && rowLock > advisory && authorization > rowLock,
    "caller authorization must occur after advisory and Super Admin row locks");
});
