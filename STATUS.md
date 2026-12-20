# Sikkha Nogori — Status Sync

**Audit date:** 2026-12-19 (Bangladesh time, UTC+06:00)  
**Scope:** Read-only GitHub, Supabase, source, and deployment metadata review.  
**Safety:** This branch adds documentation only. No application code, SQL, migration, Supabase data/RLS, Vercel setting, or production change is included. The 11 PRs listed below are the pre-existing open feature/work PRs; this documentation PR (#61) is excluded from that 11-item audit list.

## 1. GitHub baseline

- Repository: `kamruzzaman26/Sikkha`
- Current `main` SHA: `cc756bd3f0222180fbc5823207725f3e60b26a18`
- This is PR #58's merged commit (`feat(home): render homepage builder hero title and text (#58)`). Confirmed: yes, PR #58 is present at the current main tip.
- PR #58 is merged; the 11 open PRs below are separate branches.

## 2. Pre-existing open PRs audited (11; excludes this docs-only PR #61)

Recommendations are review guidance only. No PR has been closed, merged, or modified by this status sync.

1. **PR #60 — Keep**  
   Branch: `feat/courses-card-cover`  
   Subject: Show cover images on course cards.  
   Head SHA: `9a478d91f8f623a293e93fa8945ce613ad071d91`.  
   Changed files:
   - `sikkha-nogori/src/app/courses/page.tsx`
   - `sikkha-nogori/src/components/product-cover.test.mjs`
   - `sikkha-nogori/src/lib/catalog.ts`
   Latest CI: Run #1236 PASS — ESLint, Next.js type generation, Typecheck, Tests, Production Build all passed.  
   Vercel Preview: `sikkha-nogori` READY; secondary project `sikkha` CANCELED.

2. **PR #59 — Review**  
   Branch: `fix/whatsapp-button-overlap`  
   Subject: Prevent WhatsApp button overlap with mobile navigation.  
   Head SHA: `efe541036323ff1c55721a355270d72e041ebd13`.  
   Changed file: `sikkha-nogori/src/components/whatsapp-button.tsx`.  
   Latest CI: Run #1231 PASS — ESLint, Next.js type generation, Typecheck, Tests, Production Build all passed.  
   Vercel Preview: both `sikkha` and `sikkha-nogori` READY.  
   Review note: PR base SHA is `9824c0d715a8d12e399535d32d37053438824ecb`, older than current main. The current diff also adds book-detail-page-specific WhatsApp visibility logic; review this behavior against the PR's narrower summary before any merge.

3. **PR #52 — Review**  
   Branch: `feat/coupon-system`  
   Subject: Add per-user coupon limits and admin editing.  
   Changed files include coupon admin/checkout UI and `supabase/migrations/20261213230000_coupon_per_user_limit.sql`.  
   Live database currently has `coupons` and `coupon_redemptions`, but no `per_user_limit` column. The PR description says its migration has not been applied to live Supabase. Keep migration execution separate and owner-approved.

4. **PR #27 — Keep**  
   Branch: `test/sslcommerz-ipn-validation`  
   Subject: Add automated SSLCOMMERZ IPN validation tests.  
   Changed files: `package.json`, IPN route, `sslcommerz-ipn.mjs`, and its test file.  
   Test-only payment-validation coverage remains useful; rebase/review against current main before considering merge.

5. **PR #20 — Supersede**  
   Branch: `feature/checkout-steps`  
   Subject shown by GitHub: “Admin navy design from admin-professional-finish”.  
   Changed files are the older admin dashboard/layout/sidebar design set. It overlaps the newer admin redesign work in PR #7 and PR #8 and has an old base.

6. **PR #10 — Review**  
   Branch: `fix/mobile-layout-overflow`  
   Subject: Fix mobile viewport, bottom navigation and CI lint errors.  
   Changed files cover blog/book detail, global CSS/layout, site chrome/header/shell. Review whether its useful fixes are already present in current main; it overlaps PR #9's older viewport work.

7. **PR #9 — Supersede**  
   Branch: `fix/homepage-mobile-viewport-overflow`  
   Subject: Fix mobile viewport and root horizontal overflow.  
   Changed files: global CSS, root layout, site header. Older and narrower overlap with PR #10 and newer mobile work.

8. **PR #8 — Review**  
   Branch: `integration/missing-features-audit`  
   Subject: Prepare missing Sikkha features safely.  
   Draft PR; includes admin dashboard and Admin Book Importer/README work. Review independently for scope and overlap with PR #7 before any merge.

9. **PR #7 — Supersede**  
   Branch: `admin-professional-finish`  
   Subject: Finish admin navy-blue redesign and mobile navigation.  
   Older admin dashboard/layout/sidebar redesign; overlaps PR #8 and PR #20.

10. **PR #6 — Review**  
    Branch: `feat/books-shop-filter-sort`  
    Subject: Add responsive filter and sort controls to book shop.  
    Changed files: books page, shop controls, catalog library. Review against current catalog behavior and current main before merge.

11. **PR #4 — Supersede**  
    Branch: `feat/current-bookstore-design-preserve-details`  
    Subject: Refresh bookstore cards and preserve book details.  
    Older book-card/catalog design work; likely superseded by later catalog/card work already on main. Do not merge without a fresh diff review.

## 3. PR #59 and #60 discrepancy notes

- PR #60's current head is `9a478d91f8f623a293e93fa8945ce613ad071d91`; the earlier `9aa03d6ccc9d432191d883dd2a0061a6816edffe` commit did fail CI Run #1233.
- Run #1233 passed ESLint and Next.js type generation, then failed Typecheck with: `src/app/courses/page.tsx(51,49): Property 'image_path' does not exist on type 'CatalogProduct'.` Tests and Production Build were skipped because typecheck failed.
- Later commits updated the catalog product type/query to include `image_path`; current PR head CI Run #1236 passed all five verification steps.
- PR #60 does **not** contain homepage duplicate-product cleanup. Its three changed files are the course page, a ProductCover test, and catalog type/query. No homepage file is changed. The catalog selection change adds `image_path`; it is not a product deduplication change.

## 4. Supabase read-only findings

Project: `egvidcdtshutvkyfbqhx`.

### Public stock view and inventory table

- Exact current columns of `public.public_product_stock`: `product_id`, `in_stock`.
- `available_copies` is **absent** from the live view, despite migration history containing `20261106073339 public_product_stock_available_copies`. This is a schema/history discrepancy requiring investigation; do not assume a view alteration is safe.
- Current view option: `security_invoker=false`.
- The view has SELECT grants for `anon` and `authenticated`.
- `product_inventory` has RLS enabled. Its policies include an authenticated admin-management policy and an anon SELECT policy limited to published, unarchived, direct-sale products.
- The `anon` role has **no SELECT table grant** on `product_inventory`; `has_table_privilege('anon', ..., 'SELECT')` is false. The view owner can read the underlying table while the view remains security-definer-style. Do not blindly switch `security_invoker` to true.

### Order stock triggers

On `public.order_items`:
- `enforce_direct_product_order_items` — `tgenabled = O` (enabled).
- `order_item_deduct_inventory` — `tgenabled = O` (enabled).

### Published products

- Published total: 11.
- `book`: 10.
- `course`: 1.
- No row currently has `is_published=true` while `status` differs from `published`.
- One published placeholder marker remains: `বাংলা ব্যাকরণ ও নির্মিতি` (slug `bangla-byakoron-o-nirmiti`), author `ফাঁকা রাখ`.
- No published title/description match was found for DEMO, Sample, A5 NOTEBOOK, or GEL PEN SET.

### Affiliate links

- Active and not soft-deleted: 9.
- Inactive and not soft-deleted: 2.
- Soft-deleted row still carrying `is_active=true`: 1.
- No published product's active, non-deleted link has an empty URL or points to `/products?category=...`.
- Published affiliate product `পড়ো ৫` currently has no active, non-deleted affiliate link.

### Coupons and RBAC

- `coupons`: exists; 2 rows.
- `coupon_redemptions`: exists; 1 row.
- `per_user_limit`: absent from both tables.
- `staff_roles`: 1 row.
- `admin_users`: 1 row.
- `user_roles`: 4 rows.
- `public.is_admin()` delegates to `private.is_admin()`, which reads `public.user_roles` and checks role `admin`.
- `public.has_permission()` delegates to `private.has_permission()`, which reads `public.staff_roles` joined to `public.role_permissions`.
- `admin_users` is not directly read by either function.
- Migration history records version `20261213152159`, name `staff_role_admin_sync_and_products_rls_20261213210000`. The live `public.admin_set_staff_role` wrapper and `private.admin_set_staff_role` implementation exist.
- The live `products` table has two consolidated policies: public SELECT for published products and authenticated staff ALL access through `has_permission('manage_products')`. Therefore the staff-role/admin-sync migration and the two-policy products arrangement are present in live migration history/schema. Note the recorded migration version is `20261213152159`; `20261213210000` appears in its name, not as the recorded version.

## 5. HTTP and sitemap status

Live HTTP status codes for `/`, `/books`, `/courses`, `/admin/login`, and `/sitemap.xml`: **NOT VERIFIED**. The available web/browser access did not return HTTP responses, so no 200/3xx/4xx/5xx status is claimed.

Live sitemap contents and whether it currently contains a demo/draft URL: **NOT VERIFIED**.

Source-level note from current `sitemap.ts`:
- Book sitemap entries use `getPublishedBookSlugs()`.
- Other product entries filter `is_published=true` and `archived_at IS NULL`, but do not explicitly filter `status='published'`.
- The current database query found no active, unarchived row with `is_published=true` and a non-published status. This is not a substitute for reading the live sitemap response.

## 6. Remaining work priority (P0–P3)

### P0 — Security and production data-contract verification

1. Reconcile the live `public_product_stock` view definition with the recorded `available_copies` migration. Confirm which columns the current app actually expects before proposing any DDL. Preserve `security_invoker=false` during investigation; do not grant anon direct access to `product_inventory` or change the view mode without a reviewed access design.
2. Independently test the live role model and admin flows: `is_admin()` uses `user_roles`; `has_permission()` uses `staff_roles` + `role_permissions`; `admin_users` is a separate legacy table. Confirm synchronization and least-privilege behavior before any RBAC change.
3. Verify stock deduction and direct-product order invariants using safe non-production tests; both order-item triggers are enabled in production. No live order or inventory mutation is part of this status sync.

### P1 — Published catalog and commerce correctness

1. Review the published `বাংলা ব্যাকরণ ও নির্মিতি` author placeholder and the missing active affiliate link for `পড়ো ৫`.
2. Keep affiliate URL integrity checks in the release checklist; current active non-deleted published links have no blank or category-list URLs.
3. Decide and review the coupon `per_user_limit` schema change separately. The PR migration is not reflected in the live column list; do not run it without a separate explicit approval.
4. Confirm sitemap query semantics for non-book products and validate the actual live sitemap before release.

### P2 — Route, device, and transaction smoke tests

1. Obtain authoritative HTTP status and response checks for `/`, `/books`, `/courses`, `/admin/login`, and `/sitemap.xml`.
2. Verify WhatsApp/mobile bottom-navigation behavior and course/book cover rendering on real mobile devices; PR #59 and #60 remain open.
3. Exercise checkout, payment callback/IPN validation, order state, and stock deduction in a safe test environment. Do not use live production transactions for smoke testing.

### P3 — Dhaka + local-friends operating handoff

1. Prepare role-limited manual workflows for trusted helpers in Dhaka and the user's local area: catalog/book import, affiliate product/link entry, checkout/order/payment follow-up, and basic user/admin support.
2. Give each helper only the minimum access needed for their assigned workflow; do not share owner credentials or secrets.
3. Use a short operational checklist for each handoff: task owner, input/source validation, admin action, outcome confirmation, escalation contact, and a mobile smoke test.
4. Run the first operational rehearsal with non-production/test records; record issues before any wider rollout.

## 7. Explicit NOT VERIFIED list

- Live HTTP response codes for the five requested routes.
- Current live `/sitemap.xml` contents and whether it contains a demo/draft URL.
- Whether the current public UI's stock display expects `available_copies` or only `in_stock`; the live view exposes only the latter.
- Real-device behavior of PR #59's WhatsApp positioning and PR #60's course-cover UI.
- End-to-end production checkout/payment/stock behavior. No production transaction was performed.

---

**Change boundary:** This document is a status snapshot, not authorization to fix code, alter `public_product_stock`, apply migrations, modify RLS/data/Vercel, merge PRs, or deploy.
