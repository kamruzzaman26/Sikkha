import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const migration = readFileSync("../supabase/migrations/20261213230000_coupon_per_user_limit.sql", "utf8");
const actions = readFileSync("src/app/admin/coupons/actions.ts", "utf8");
const page = readFileSync("src/app/admin/coupons/page.tsx", "utf8");

test("per-user preview blocks customers at their redemption limit", () => {
  assert.match(migration, /c\.per_user_limit is not null[\s\S]*?from public\.coupon_redemptions r[\s\S]*?r\.user_id = requesting_user[\s\S]*?prior_uses >= c\.per_user_limit[\s\S]*?'per_user_limit'/);
});

test("checkout applies per-user limit only after acquiring the coupon row lock", () => {
  const lock = migration.indexOf("for update;");
  const perUserCount = migration.indexOf("select count(*) into prior_uses", lock);
  const increment = migration.indexOf("set used_count = used_count + 1", perUserCount);
  const redemption = migration.indexOf("insert into public.coupon_redemptions", increment);
  assert.ok(lock >= 0, "coupon row lock must exist");
  assert.ok(perUserCount > lock, "per-user count must run after row lock");
  assert.ok(increment > perUserCount, "usage count increments after validation");
  assert.ok(redemption > increment, "successful redemption is recorded in the same transaction");
  assert.match(migration, /coupon_per_user_limit/);
});

test("public coupon projection excludes private, inactive, scheduled, expired and exhausted coupons", () => {
  const publicProjection = migration.slice(migration.indexOf("create function private.get_public_coupons()"));
  assert.match(publicProjection, /where c\.is_active/);
  assert.match(publicProjection, /and c\.show_publicly/);
  assert.match(publicProjection, /c\.starts_at is null or c\.starts_at <= now\(\)/);
  assert.match(publicProjection, /c\.expires_at is null or c\.expires_at > now\(\)/);
  assert.match(publicProjection, /c\.usage_limit is null or c\.used_count < c\.usage_limit/);
});

test("admin edit requires marketing permission, validates limits and records activity", () => {
  const editAction = actions.slice(actions.indexOf("export async function updateCoupon("), actions.indexOf("export async function updateCouponFlag("));
  assert.match(editAction, /requirePermission\("manage_marketing"/);
  assert.match(editAction, /logActivity\(supabase, "coupon_updated"/);
  assert.match(editAction, /discountType === "percent" \? 100/);
  assert.match(editAction, /usageLimit < existing\.used_count/);
  assert.match(editAction, /updateQuery\.lte\(\"used_count\", usageLimit\)/);
  assert.match(editAction, /perUserLimit !== null && \(!Number\.isInteger\(perUserLimit\) \|\| perUserLimit < 1/);
  assert.match(editAction, /discount_type: discountType/);
  assert.match(editAction, /max_discount: maxDiscount/);
  assert.doesNotMatch(editAction, /from\("orders"\)\.update/);
});

test("admin edit UI exposes discount, caps, dates, total and per-user limits and visibility", () => {
  for (const name of ["discountType", "value", "minOrder", "maxDiscount", "startsAt", "expiresAt", "usageLimit", "perUserLimit", "isActive", "showPublicly"]) {
    assert.ok(page.includes(`name="${name}"`), `missing edit field: ${name}`);
  }
});
