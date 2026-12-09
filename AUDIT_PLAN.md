# AUDIT_PLAN.md — Sikkha Nogori

## Objective
Produce a fact-based, prioritized assessment of reliability, security, maintainability, and UX **without modifying code, data, infrastructure, or live settings**.

## Audit rules
- Read-only inspection only.
- Do not commit, push, merge, deploy, run migrations, change Supabase settings, or mutate production data.
- Never expose secrets. Report variable names/configuration presence only, not values.
- Verify branch, repository layout, scripts, and environment before conclusions.
- Each finding must include evidence and confidence; distinguish confirmed issues from hypotheses.

## Phase 0 — Baseline
- [ ] Confirm repository and application directory.
- [ ] Inspect git status, branch, recent commits, and overlapping PRs.
- [ ] Read applicable `AGENTS.md` files.
- [ ] Inspect package scripts, lockfile, framework versions, and CI workflows.
- [ ] Identify tests and local configuration without printing secret values.
- [ ] Record baseline test/build status if safe and local.

## Phase 1 — Architecture and code health
- [ ] Map App Router routes, layouts, loading/error boundaries, API routes, server actions, and middleware.
- [ ] Check client/server boundaries and accidental server-secret exposure.
- [ ] Review TypeScript, lint, dependencies, duplication, and maintainability.
- [ ] Review error handling, logging, and observability.
- [ ] Check accessibility: labels, keyboard navigation, focus, contrast, semantics.

## Phase 2 — Authentication and authorization (P0)
- [ ] Trace sign-in/out, session refresh, and protected routes.
- [ ] Verify server-side authorization for privileged actions.
- [ ] Check object-level authorization and cross-user data isolation.
- [ ] Reconcile role source-of-truth across code, docs, and migrations.
- [ ] Inspect RLS enablement/policies for exposed tables and views.
- [ ] Review elevated RPCs, grants, SECURITY DEFINER, ownership, and search_path.
- [ ] Check service-role and secret usage in browser bundles/public env vars.

## Phase 3 — Database and migrations (P0)
- [ ] Inventory migration files and ordering.
- [ ] Compare migration-defined contracts with application queries and docs.
- [ ] Identify missing bootstrap objects, schema drift, destructive operations, and non-idempotency.
- [ ] Review foreign keys, unique constraints, indexes, nullability, and cascades.
- [ ] Check transactionality/races in stock, order, and payment mutations.
- [ ] Determine whether a fresh disposable local database is reproducible; do not use remote DB.
- [ ] Record what requires owner-confirmed verification against the actual Supabase project.

## Phase 4 — Commerce and catalog (P0/P1)
- [ ] Product list/detail, category, search, sort, pagination, and availability.
- [ ] Validate cart price and quantity server-side; never trust client totals.
- [ ] Inventory mutation correctness and concurrency.
- [ ] Order lifecycle, ownership, status transitions, and idempotency.
- [ ] Payment initiation/callback/IPN verification, amount/currency/order matching, replay and failure handling.
- [ ] Refund/cancel/failed-payment handling and reconciliation.
- [ ] Affiliate link/tracking correctness, disclosure, and safe redirects.
- [ ] Classify features as complete, partial, or UI-only based on evidence.

## Phase 5 — Courses and entitlements (P1)
- [ ] Enrollment and purchase eligibility.
- [ ] Grant access only after verified payment or authorized admin action.
- [ ] Enforce content access server-side.
- [ ] Handle expiry, refund, cancellation, and duplicate events.
- [ ] Scope progress and learner data to the correct user.

## Phase 6 — UI, mobile, and UX (P1/P2)
- [ ] Test critical journeys on narrow screens and desktop.
- [ ] Check loading, empty, error, and success states.
- [ ] Validate form errors, labels, and accessibility.
- [ ] Review navigation, search, cart, account, admin, and course flows.
- [ ] Check image sizing, layout shifts, and broken assets.

## Phase 7 — SEO, performance, and operations (P2)
- [ ] Metadata, canonical URLs, sitemap, robots, structured data, and social previews.
- [ ] Image optimization, caching, bundle size, and unnecessary requests.
- [ ] Core Web Vitals opportunities; do not claim measured metrics without measurement.
- [ ] CI coverage, dependency/secret scanning, and branch protection.
- [ ] Vercel environment separation, preview safety, and rollback readiness.
- [ ] Error monitoring and actionable logs.

## Finding format
For each finding include:
- ID/title; severity (P0 critical, P1 high, P2 medium, P3 low)
- Status (confirmed / likely / needs live verification)
- Evidence (exact path, line/symbol, test/log)
- Impact and plausible failure/exploit scenario
- Recommended fix, scope, dependencies
- Test/verification plan and rollback/mitigation
- Confidence (high / medium / low)

## Deliverables
1. Executive summary and confidence.
2. Evidence-backed findings sorted by severity/user impact.
3. Architecture map.
4. Unknowns requiring owner/provider confirmation.
5. Small-PR repair sequence.
6. Explicit confirmation that no changes/live operations were performed.

## Exit criteria
- Every phase checked or marked blocked/not applicable with reason.
- P0/P1 findings have reproducible evidence or are clearly labeled unverified.
- No secrets or personal data in report.
