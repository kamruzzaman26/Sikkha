import test from "node:test";
import assert from "node:assert/strict";
import { normalizeAdminRedirect, resolveAdminLanding } from "./admin-login-redirect.mjs";
test("rejects external and unrecognized redirects", () => {
  assert.equal(normalizeAdminRedirect("/admin"), "/admin");
  assert.equal(normalizeAdminRedirect("/admin/dashboard"), "/admin/dashboard");
  for (const value of ["https://evil.example", "//evil.example", "/admin/login", "/admin/../../"]) assert.equal(normalizeAdminRedirect(value), null);
});
test("legacy full administrator defaults to dashboard", () => assert.equal(resolveAdminLanding({hasDashboard:true,hasProducts:true}), "/admin/dashboard"));
test("products-only staff lands on catalog", () => assert.equal(resolveAdminLanding({hasDashboard:false,hasProducts:true}), "/admin"));
test("authorized requested route honored and denied route falls back", () => {
  assert.equal(resolveAdminLanding({requestedDestination:"/admin",hasDashboard:true,hasProducts:true}), "/admin");
  assert.equal(resolveAdminLanding({requestedDestination:"/admin/dashboard",hasDashboard:false,hasProducts:true}), "/admin");
  assert.equal(resolveAdminLanding({hasDashboard:false,hasProducts:false}), null);
});
