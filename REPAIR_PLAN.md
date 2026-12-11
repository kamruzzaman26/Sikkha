# REPAIR_PLAN.md — Sikkha Nogori

## Purpose
Turn verified audit findings into small, testable, reversible repairs. This plan does not itself authorize implementation, migrations, merges, or deployment.

## Owner approval gates
Explicit approval is required before:
- Editing behavior, security rules, payment/order logic, or data contracts.
- Adding/upgrading dependencies.
- Creating/applying migrations.
- Changing Supabase/Vercel settings or production environment.
- Committing, pushing, merging, or deploying.

## Prioritization
- **P0 Critical:** confirmed auth bypass, data exposure, payment-integrity issue, destructive data risk, or site-wide outage.
- **P1 High:** core checkout/catalog/course access materially broken or unsafe.
- **P2 Medium:** significant UX/reliability/performance/maintainability issue with workaround.
- **P3 Low:** polish, minor accessibility/SEO, or non-blocking cleanup.

Consider likelihood, exposure, and user impact; do not rank by label alone.

## Repair tracks (only where audit evidence supports them)

### A — Identity, roles, access control (P0)
- Reconcile documented role model, application checks, and migration objects.
- Confirm source of truth with owner before schema/policy changes.
- Add server-side allowed/denied authorization tests.
- Verify RLS and least-privilege grants.
- Review elevated RPC safety and execution permissions.
- **Acceptance:** unauthorized requests are denied server-side; valid flows continue; tests cover both.

### B — Migration reproducibility and schema drift (P0)
- Inventory expected tables, views, functions, triggers, grants, and policies read-only.
- Identify missing baseline migrations and ordering/dependency defects.
- Propose reviewed, preferably additive migrations where appropriate.
- Prepare backup, staging verification, rollback/forward-fix, and post-migration checks.
- **Acceptance:** disposable local/staging DB builds reproducibly and app contracts match migrations.
- **Gate:** no remote migration unless owner identifies target and explicitly approves.

### C — Payment/order integrity (P0/P1)
- Trace complete provider-to-order lifecycle.
- Verify callback authenticity, order, amount/currency, status transition, and idempotency.
- Protect stock/order updates from races and duplicate notifications.
- Test success, failure, replay, mismatch, and out-of-order events.
- **Acceptance:** only verified events mark orders paid/grant entitlements; repeats do not duplicate effects.

### D — Catalog and inventory (P1)
- Validate inputs and prices on server.
- Correct category/search/filter/sort/pagination contracts.
- Make stock mutations atomic and prevent negative stock under concurrency.
- Test unavailable products and invalid quantities.
- **Acceptance:** server/UI agree; client-supplied prices and stock are not trusted.

### E — Course access and entitlements (P1)
- Define canonical entitlement source.
- Grant access only after verified payment or explicit authorized action.
- Enforce server-side access and user-scoped progress.
- Handle refunds, cancellation, expiry, duplicate events.
- **Acceptance:** no unauthorized access and legitimate access behaves as expected.

### F — UX, responsive design, accessibility (P2)
- Fix evidenced high-impact mobile layout/navigation issues first.
- Add dependable loading/empty/error states.
- Improve keyboard/focus and form accessibility.
- **Acceptance:** critical journeys work at mobile and desktop breakpoints without blocking regressions.

### G — SEO, performance, operations (P2/P3)
- Fix measured bottlenecks rather than speculative ones.
- Address metadata, sitemap, structured data, caching, and image optimization where evidence supports.
- Improve CI and monitoring gaps.
- **Acceptance:** checks pass and improvement is measured or functionally documented.

## Per-issue execution template
1. Finding ID/title
2. Evidence and reproduction
3. Impact/severity
4. Acceptance criteria
5. Minimal implementation plan
6. Expected files and migration impact
7. Security/privacy review
8. Tests
9. Rollback/mitigation
10. Owner approval
11. Result and residual risk

## PR rules
- One coherent issue per PR.
- Small diffs; no unrelated cleanup.
- Include tests and manual verification steps.
- Explain schema/API changes and compatibility.
- No credentials, production data, or private screenshots.
- State whether migration/deployment is needed.
- Do not merge/deploy without owner approval.

## Release checklist
- [ ] Owner approved exact change and target environment.
- [ ] Diff reviewed; no secrets/unrelated files.
- [ ] Relevant lint/typecheck/tests/build run and recorded.
- [ ] Security/data impact reviewed.
- [ ] Migration/backup/rollback plan approved if relevant.
- [ ] Preview/staging validated.
- [ ] Owner explicitly approved merge/deploy.
- [ ] Post-release smoke checks documented.

## Current status
This is a framework, not a claim that listed defects exist. Populate it with verified findings from `AUDIT_PLAN.md`; mark unknowns honestly and never invent issues.
