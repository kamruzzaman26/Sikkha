# AGENTS.md — Sikkha Nogori

## Purpose
Defines safe, consistent working rules for AI coding assistants and contributors.

## Project context
- Repository: `kamruzzaman26/Sikkha`
- Application directory historically used: `sikkha-nogori/`
- Reported stack: Next.js App Router, TypeScript, Tailwind CSS, Supabase, and Vercel.
- Verify current structure and scripts before relying on this context.

## Mandatory operating rules
1. **Audit first:** inspect relevant code, tests, migrations, and instructions before editing.
2. **No unapproved live changes:** do not commit, push, merge, deploy, modify production data, run production migrations, or change live settings unless the owner explicitly approves that exact action.
3. **No production assumptions:** do not assume a Supabase project, schema, environment, or deployment is production without owner confirmation.
4. **Secrets:** never print, commit, expose, or copy secrets, service-role keys, tokens, passwords, or private environment values into logs, reports, prompts, or client code.
5. **Database safety:** do not run destructive SQL, reset databases, drop/rename columns, alter RLS, or change privileged functions without explicit approval and a documented verification/rollback plan.
6. **Minimal scope:** one PR/task should address one coherent concern. Avoid broad rewrites and unrelated formatting.
7. **Preserve contracts:** identify expected behavior before changing implementation. Do not silently change product, payment, access-control, or data semantics.
8. **Evidence-based claims:** cite exact paths/symbols and actual command output. Separate verified facts from hypotheses and unknowns.
9. **Dependencies:** do not add, remove, or upgrade dependencies unless necessary, justified, and included in the approved scope.
10. **Honest reporting:** report only checks actually run; disclose failures, skipped checks, limitations, and residual risks.

## Required workflow

### Before implementation
- Inspect repository status and current branch.
- Read this file and any nested `AGENTS.md`.
- Identify relevant routes, components, server actions/API handlers, database access, policies, migrations, and tests.
- Check for overlapping issues/PRs.
- Present problem, evidence, risk, minimal plan, expected files, and test plan.
- Wait for owner approval when behavior, security, data, dependencies, or infrastructure will change.

### During implementation
- Keep changes focused and reviewable.
- Enforce privileged authorization server-side; hiding UI is not authorization.
- Validate untrusted input at boundaries.
- Scope user data to the authenticated user.
- Avoid leaking internal errors, secrets, or sensitive records.
- Add/update tests for changed behavior and security boundaries.
- Never weaken tests, lint, types, RLS, or validation merely to make CI pass.

### After implementation
- Review the complete diff for accidental changes and secrets.
- Run relevant checks and broader checks where feasible.
- Report summary, changed files, security/data implications, actual checks and outcomes, skipped checks and reasons, migration/rollback notes, and remaining risks.
- Leave commit, push, merge, and deployment to the owner unless explicitly approved.

## Security review checklist
- Authentication is verified server-side.
- Authorization is checked for every privileged operation and object access.
- Supabase RLS and policies are least-privilege where applicable.
- Service-role credentials remain server-only.
- Elevated RPCs have safe ownership, search path, grants, and input validation.
- Payment callbacks/webhooks verify authenticity, amount, currency, order identity, and idempotency per provider requirements.
- Inventory/order mutations are atomic or protected against race conditions.
- Errors/logs do not disclose secrets or personal data.
- Redirects, uploads, and external URLs are validated.

## Commands
Inspect `package.json` and use actual scripts; do not assume command names. Common checks may include lint, typecheck, unit/integration tests, and production build. Never run commands that reset, seed, migrate, or mutate a remote database without explicit approval.

## Completion definition
A task is complete only when acceptance criteria are met, the diff is reviewed, relevant checks are reported honestly, and no unapproved live action occurred.
