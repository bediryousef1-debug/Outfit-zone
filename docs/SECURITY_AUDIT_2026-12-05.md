# Outfit Zone — Security Audit and Remediation Report
Date: 2026-12-05

## 1. Scope, baseline, and safety

- Repository: `bediryousef1-debug/Outfit-zone`
- Production URL: `https://outfitzone-eg.vercel.app`
- Base branch inspected: `main`
- Working branch: `security-hardening-2026-12-05`
- Safety branch: `pre-security-hardening-2026-12-05`
- Review PR: [#54 — Security hardening](https://github.com/bediryousef1-debug/Outfit-zone/pull/54)

The work was performed in the existing repository and existing architecture. No production deployment was triggered. No production database migration was executed. No destructive SQL or production inventory/customer test was run.

## 2. Read-only audit of the live Supabase project

The connected production project was inspected with read-only catalog queries and Supabase Security/Performance Advisors. No SQL write, migration, or data mutation was performed.

### Live schema drift confirmed
- The live database contains the core storefront/order tables, but does **not** contain `public.coupons`, `public.analytics_events`, or `public.abandoned_checkouts`.
- Live `public.orders` is missing `order_source`, `coupon_code`, and `discount_amount`, which are introduced by the repository's existing migration 009.
- The live migration tracking table lists only two custom migrations. This does not prove that every earlier schema file is absent, but it does mean the repository's numbered migration history is not fully represented.
- The server code previously fell back to process-local data when some of these tables were missing. This branch now fails closed for coupon administration, analytics persistence, and abandoned-checkout persistence instead of pretending memory-only writes are durable.
- **Migration 009 is a prerequisite** for the atomic checkout migration and the existing coupon/analytics/abandoned-checkout functionality. Do not apply migration 012 before 009.

### Live RLS and Storage observations
- RLS is enabled on the inspected public application tables.
- `public.customers` has RLS enabled and no policies; direct anon/authenticated access is therefore denied. Server-side service-role access remains the intended path.
- The actual public image bucket is `site-images`, not `product-images`. It was public-read, had no upload size limit and no MIME allowlist, and contained existing WebP and JPEG objects. The new migration targets the real bucket and limits future uploads to WebP; existing objects remain readable.
- Public insert policies existed for product comments and reviews. These allow direct Supabase writes that bypass Vercel rate limiting; their removal is deferred until after the server submission endpoint is deployed.
- Existing policies intentionally allow public reads of active storefront content and admin management. The Supabase performance advisor also reports multiple permissive read policies; these are not automatically access-control vulnerabilities.

### Live Supabase Security Advisor
- Anonymous EXECUTE grants were present on `admin_save_product`, `admin_set_order_status`, `create_guest_order`, `generate_order_number`, `get_guest_order_receipt`, and `rls_auto_enable`.
- `admin_save_product` and `admin_set_order_status` contain internal `is_admin()` checks, but anonymous execution is unnecessary and is revoked by migration 011.
- `get_guest_order_receipt` was publicly callable but token-gated. This branch routes browser receipt lookups through the shared-rate-limited server API; migration 020 revokes direct anon/authenticated RPC execution while retaining service-role execution.
- `rls_auto_enable` is an event-trigger function and should not be callable as a public RPC; migration 011 revokes public execution.
- `set_shipping_rate_updated_at()` had no fixed search path; migration 011 sets one.
- Supabase Auth leaked-password protection is **disabled**. This is a dashboard Auth setting, not a SQL migration; enable it in Supabase Authentication settings after checking the impact on password changes.
- Performance advisor reported five unindexed foreign keys; migration 019 adds supporting indexes. It also reported unused indexes; they are intentionally not removed without workload evidence.

## 3. Prioritized findings

### OZ-SEC-001 — Customer personal data and receipt tokens committed to a public repository
- Severity: **Critical**
- Affected file: `data/orders.json`
- Root cause: a runtime order snapshot was tracked in a public Git repository.
- Evidence / impact: the file contained a real order record with customer name, phone, address, and public/receipt tokens.
- Fix in this branch: deleted the tracked file and added `/data/*.json` to `.gitignore`.
- Status: **Not fully remediated yet.** The file remains on `main` until the PR is merged, and deletion from a branch does not erase prior Git history, public forks, or caches.
- Required action: invalidate/rotate the exposed order tokens where possible. Git history rewriting requires explicit approval and coordination. Do not treat the exposed tokens as secret.

### OZ-SEC-002 — Checkout discount derived from browser-controlled totals
- Severity: **High**
- Affected: `server.ts`, `POST /api/orders`; `src/pages/CheckoutPage.tsx`
- Root cause: the previous server flow derived coupon discount from client-supplied line totals before the database RPC recalculated product prices.
- Exploitation: a caller could inflate submitted line totals to obtain an excessive percentage discount.
- Fix in this branch: the browser now sends only variant IDs and quantities. The server calls `create_guest_order_atomic()`; PostgreSQL retrieves product prices and calculates subtotal, discount, shipping, and final total. The previous post-RPC discount calculation was removed.
- Status: implemented in code; requires migration 012 and coordinated deployment before it is active in production.

### OZ-SEC-003 — Coupon redemption and order creation were non-atomic
- Severity: **High**
- Affected: `server.ts`; coupon and order migrations
- Root cause: order creation, discount metadata updates, and coupon usage increments previously occurred in separate operations. Concurrent requests could exceed usage limits, and partial failures could leave inconsistent data.
- Fix in this branch: migration 012 introduces a single PostgreSQL transaction. It locks the coupon row, locks inventory rows in deterministic order, validates coupon expiration/activation/minimum purchase/maximum uses/per-customer limits, caps the discount at the eligible subtotal and optional maximum discount, creates order/items/history, decrements stock, and increments coupon usage only inside the same transaction. Any exception rolls back all work.
- Status: code and migration prepared; database execution and concurrency tests remain pending.

### OZ-SEC-004 — Duplicate orders possible after network retries
- Severity: **High**
- Affected: `src/services/api.ts`, `server.ts`, migration 012
- Root cause: repeated submissions had no stable idempotency identity.
- Fix in this branch: the browser stores a random UUID for an unchanged checkout payload and sends it in the `Idempotency-Key` header. PostgreSQL serializes requests sharing that key, stores a SHA-256 request fingerprint, returns the original order on a valid retry, and rejects reuse with a different payload.
- Status: implemented; migration and staging retry tests pending.

### OZ-SEC-005 — Rate limiting was process-local and proxy-header trust was unsafe
- Severity: **High**
- Affected: `server.ts`, previous login attempt map and client-IP helper
- Root cause: a JavaScript `Map` is not shared across Vercel Serverless instances; the previous code trusted the first client-supplied `X-Forwarded-For` value.
- Root cause also included the browser calling Supabase `signInWithPassword` directly, bypassing the server login limiter.
- Fix in this branch: AdminAuthContext now authenticates through `/api/admin/login` and installs the returned session in sessionStorage. The in-memory login limiter was removed. Migration 013 adds a shared PostgreSQL rate-limit table and atomic RPC. The API uses an HMAC of the trusted Vercel `x-real-ip` value (or socket address outside Vercel), never reads `X-Forwarded-For`, returns HTTP 429 and `Retry-After`, and applies separate IP/account/phone buckets to login, orders, tracking, lookup, checkout-start, coupons, analytics, comments, Telegram, and the general public API.
- Status: implemented; migration 013 must be applied before deployment. Confirm the Vercel runtime supplies the expected `x-real-ip` header in the deployed environment.

### OZ-SEC-006 — Admin identity checks relied on email-pattern matching
- Severity: **High**
- Affected: `server.ts`, admin authorization paths; `public.is_admin()`
- Root cause: manual admin checks used `ILIKE` with a user-controlled authenticated email. SQL wildcard characters in an email could match a different admin row. Admin checks were also not consistently bound to immutable Auth user IDs.
- Fix in this branch: centralized checks use Supabase Auth user ID first and exact email equality only for legacy rows whose `user_id` is NULL. Migration 016 backfills existing admin rows from `auth.users` and changes `is_admin()` so linked rows authorize only the matching `auth.uid()`. Anonymous execution of the admin-check function is revoked.
- Status: implemented; migration 016 pending. Legacy admin rows that cannot be matched to an Auth user remain email-only until manually reviewed.

### OZ-SEC-007 — Public table access bypassed server-side controls
- Severity: **High**
- Affected: coupons, analytics events, abandoned checkouts, product comments/reviews; migrations 015 and 017
- Root cause: public Supabase table policies allowed direct coupon reads and direct analytics, abandoned-checkout, and comment/review inserts, bypassing Vercel API rate limits and exposing active coupon definitions.
- Fix in this branch: storefront coupon validation, analytics events, abandoned-checkout records, and public comments now go through server APIs with validation and shared rate limits. Migrations 015 and 017 revoke the corresponding anonymous/authenticated direct table permissions and remove the bypass policies. Admin access remains through server-side authorization and admin RLS policies.
- Status: implemented; migrations pending. Verify any external clients not present in this repository before applying permission changes.

### OZ-SEC-008 — Product image uploads trusted browser MIME metadata
- Severity: **Medium**
- Affected: `src/lib/supabase.ts`, `src/services/api.ts`, `server.ts`, Storage policies
- Root cause: the previous browser upload path relied on the declared MIME type and had an obsolete fallback endpoint.
- Fix in this branch: images are signature-checked in the browser, SVG/GIF and unsupported formats are rejected, input size and decoded dimensions are bounded, and the image is re-encoded as WebP. Product and editorial uploads now pass through an authenticated server endpoint that verifies RIFF/WEBP bytes and Sharp metadata before using the server-only client. The endpoint writes to the actual `site-images` bucket using fixed `products/` or `editorial/` prefixes. Storage is restricted to WebP and 1 MB; migration 018 removes direct client upload permission while retaining public reads and existing admin cleanup policy.
- Status: implemented; migrations 014 and 018 pending. Storage behavior has not been tested against staging.

### OZ-SEC-009 — Telegram webhook fallback secret and unrestricted destination
- Severity: **High**
- Affected: `server.ts`, Telegram webhook and set-webhook routes
- Root cause: the webhook secret could be derived from a predictable fallback, validation could be skipped when configuration was absent, and the admin setup route accepted an arbitrary destination URL.
- Fix in this branch: production webhook requests fail closed unless an explicit 32–256 character secret is configured; comparison is constant-time; webhook setup accepts only `SITE_URL/api/telegram-webhook`; sender authorization remains enforced by the Telegram admin user-ID allowlist. Token-bearing network errors are no longer written to logs.
- Status: code implemented. Configure the new strong secret and verify Telegram webhook registration before production deployment.

### OZ-SEC-010 — Public health endpoint exposed operational details
- Severity: **Medium**
- Affected: `server.ts`, `GET /api/health`
- Root cause: the response disclosed Supabase/Telegram configuration and order/customer counts.
- Fix: public response now contains only service status and timestamp, with `Cache-Control: no-store`.

### OZ-SEC-011 — Oversized JSON requests
- Severity: **Low**
- Affected: `server.ts`
- Root cause: global JSON body limit was 10 MB.
- Fix: global JSON limit is 1 MB. Image upload has its own 1 MB raw-body parser and content validation.

### OZ-SEC-012 — Security headers and framing protection incomplete
- Severity: **Medium**
- Affected: `vercel.json`
- Fix: added HSTS, nosniff, Referrer-Policy, X-Frame-Options, Permissions-Policy, and a preliminary Content-Security-Policy-Report-Only policy. CSP remains report-only because production violation telemetry has not been collected; it is not claimed as an enforced final CSP.

### OZ-SEC-013 — Browser auth tokens persisted in localStorage
- Severity: **Medium**
- Affected: `src/lib/supabase.ts`, `src/context/AdminAuthContext.tsx`
- Root cause: Supabase browser auth used its default persistent localStorage adapter, and obsolete custom admin token keys could remain.
- Fix: Supabase sessions now use sessionStorage (or an in-memory fallback if unavailable), and legacy persistent token keys are cleared. Admin users may need to sign in again once.
- Remaining risk: sessionStorage is still accessible to same-origin JavaScript. HttpOnly-cookie sessions would require a broader auth architecture change; XSS prevention and CSP enforcement remain important.

### OZ-SEC-014 — Internal exception messages returned to clients
- Severity: **Low**
- Affected: multiple API catch blocks in `server.ts`
- Fix: raw database/runtime exception messages were replaced with generic client errors; logs avoid printing Telegram token-bearing request URLs.

### OZ-SEC-015 — Dependency advisories
- Severity: **High / Moderate / Low**
- Affected dependencies in the committed Bun lockfile
- Initial audit found 12 vulnerabilities: 6 high, 5 moderate, 1 low. Packages included body-parser 1.20.8, qs 6.16.0, sharp 0.34.5, source-map-js 1.2.1, and Vite 8.3.1.
- Fix: updated compatible packages without adding dependencies or crossing major versions: body-parser 1.20.9, qs 6.16.1, source-map-js 1.2.2, sharp 0.35.6, and Vite 8.4.1. The updated lockfile is committed.
- Verification: Bun audit reported **no vulnerabilities found across 250 packages** on the tested PR head.

### OZ-SEC-016 — Coupon administration persistence/schema mismatch
- Severity: **Medium**
- Affected: `server.ts`, admin coupon create/update/delete endpoints
- Root cause: the previous create path supplied a non-UUID custom ID and wrote fields that did not match the database schema; database failures could fall back to ephemeral memory.
- Fix: the server now lets PostgreSQL generate coupon IDs, validates coupon values and limits, uses schema field names, and returns safe errors rather than reporting success for an in-memory-only change.


### OZ-SEC-017 — Live database schema is behind the application migration contract
- Severity: **High**
- Affected: `supabase/migrations/009_order_enhancements_coupons_analytics.sql`, `server.ts`, orders/coupons/analytics persistence
- Root cause: live catalog inspection found no `coupons`, `analytics_events`, or `abandoned_checkouts` tables and no `orders.order_source`, `orders.coupon_code`, or `orders.discount_amount` columns.
- Impact: code that expects these tables/columns can fail or fall back to ephemeral process memory, so coupon definitions, analytics, abandoned checkouts, and coupon metadata are not reliably durable.
- Fix: existing migration 009 is now explicitly included as a prerequisite in the deployment sequence. This branch's server endpoints fail closed rather than reporting success for memory-only persistence.
- Status: **Not fixed in production.** Migration 009 must be reviewed and applied to staging, then production with approval. Do not blindly replay migrations 001–008; the live schema already contains their core tables and functions.

### OZ-SEC-018 — Supabase leaked-password protection disabled
- Severity: **Medium**
- Affected: Supabase Auth project configuration
- Root cause: live Supabase Security Advisor reports leaked-password protection disabled.
- Fix required: enable leaked-password protection in Supabase Authentication settings. This is a dashboard configuration change and was not changed by SQL or this PR.
- Status: pending operator action.

## 4. Changes made

- `.env.example`
- `.github/workflows/quality-check.yml`
- `.gitignore`
- `bun.lock`
- Deleted `data/orders.json`
- `docs/SECURITY_AUDIT_2026-12-05.md`
- `package.json`
- `scripts/check-client-secrets.mjs`
- `scripts/check-security-hardening.mjs`
- `server.ts`
- `src/context/AdminAuthContext.tsx`
- `src/lib/supabase.ts`
- `src/pages/CheckoutPage.tsx`
- `src/services/api.ts`
- `src/services/customerManagement.ts`
- `src/types/index.ts`
- `supabase/migrations/011_security_definer_search_path.sql`
- `supabase/migrations/012_atomic_checkout_coupon_idempotency.sql`
- `supabase/migrations/013_shared_api_rate_limits.sql`
- `supabase/migrations/014_product_image_storage_constraints.sql`
- `supabase/migrations/015_public_comment_submission_hardening.sql`
- `supabase/migrations/016_admin_identity_binding.sql`
- `supabase/migrations/017_close_direct_public_table_access.sql`
- `supabase/migrations/018_server_only_product_image_uploads.sql`
- `supabase/migrations/019_foreign_key_supporting_indexes.sql`
- `supabase/migrations/020_post_deployment_access_lockdown.sql`
- `vercel.json`

No new npm dependencies were introduced. Existing Sharp and Vite packages were upgraded to patched compatible versions. The website layout, colors, typography, animations, and storefront design were not intentionally changed.

## 5. Database migrations — NOT applied

The live database is missing the objects added by the repository's existing migration 009. Migrations have **not** been applied to staging or production.

| Migration | Purpose |
|---|---|
| 009_order_enhancements_coupons_analytics.sql (existing) | Create coupons, analytics_events, abandoned_checkouts and add order coupon/source columns; required by current app contract |
| 010_harden_function_permissions.sql (existing) | Existing function permission hardening; verify against live grants before applying |
| 011_security_definer_search_path.sql | Fix mutable search paths, revoke unnecessary anon grants, retain legacy checkout temporarily during rollout |
| 012_atomic_checkout_coupon_idempotency.sql | Atomic checkout/coupon transaction, idempotency fields/index, coupon caps; legacy RPC revocation deferred |
| 013_shared_api_rate_limits.sql | Shared PostgreSQL rate-limit storage and atomic RPC |
| 014_product_image_storage_constraints.sql | Restrict the real `site-images` bucket to 1 MB WebP uploads |
| 015_public_comment_submission_hardening.sql | Add bounded comment/review length constraints; direct write revocation deferred |
| 016_admin_identity_binding.sql | Backfill admin Auth user IDs and bind is_admin() to auth.uid() |
| 017_close_direct_public_table_access.sql | Remove direct public coupon reads and analytics/abandoned-checkout writes |
| 018_server_only_product_image_uploads.sql | Remove direct client upload policy for `site-images` |
| 019_foreign_key_supporting_indexes.sql | Add indexes for five foreign keys flagged by Supabase performance advisor |
| 020_post_deployment_access_lockdown.sql | After deployment, revoke legacy checkout and direct receipt RPCs plus public comment/review inserts |

### Required rollout order

1. On staging, inspect the live schema and apply 009, 010, 011, 012, 013, 014, 015, 016, and 019 in order. Do not blindly replay 001–008.
2. Verify the new atomic checkout RPC, rate-limit RPC, storage bucket settings, admin identity checks, and all affected storefront/admin functions on staging.
3. Apply the pre-deployment set to production only with explicit approval. Migration 013 must exist before the new server code is deployed because the API limiter fails closed without it.
4. Deploy the matching application commit. Migrations 011/012 deliberately keep the legacy checkout RPC available during this transition.
5. After the new code is live and smoke-tested, apply 017, 018, and 020. These remove direct table/upload paths and revoke the legacy checkout RPC; applying them before the code deployment would temporarily break existing client flows.
6. Enable Supabase Auth leaked-password protection in the dashboard.

No migration has been executed against production.

## 6. Test and verification results

### Passed in GitHub Actions on the tested PR head
- Bun dependency audit: **passed**, no vulnerabilities found (250 packages).
- TypeScript: **passed**.
- Production build: **passed**.
- Client bundle secret-name/value scan: **passed**, 30 JS/HTML files scanned.
- Static security hardening regression assertions: **passed**.
- SEO branch validation: **passed**.
- SEO build validation: **passed**.

The final PR head `6b7c31d6e5cd51b29447b914bb4dd4d367ba022b` completed all three GitHub Actions workflows successfully. The read-only quality workflow used frozen-lockfile installation and passed Bun audit, TypeScript, production build, client bundle scan (30 JS/HTML files), and static security regression checks. SEO branch validation and SEO build validation also passed.

### Not run / not verified
- PostgreSQL migration execution or rollback tests.
- Staging checkout concurrency and coupon-limit tests.
- API penetration/regression tests for all 18 requested attack scenarios.
- Live Vercel response-header verification.
- Production CSP violation telemetry.
- Actual Storage upload tests against Supabase staging.
- Production RLS catalog verification.
- Production Telegram webhook registration and callback tests.
- Independent SAST/DAST scan.

No claim is made that these unrun tests passed.

## 7. Remaining risks and required operator actions

1. **Public Git exposure remains urgent.** The order snapshot deletion is only in this PR; `main` still contains the file until merge, and Git history/forks remain. Invalidate the exposed tokens. History rewriting requires explicit approval.
2. Do not deploy server code until migrations 011–018 are reviewed and applied to staging, then production in a controlled maintenance window.
3. Set `TELEGRAM_WEBHOOK_SECRET` to a cryptographically random 32–256 character value using only letters, digits, underscore, or hyphen. Set `SITE_URL=https://outfitzone-eg.vercel.app` in Vercel Production and re-register the webhook.
4. Confirm `SUPABASE_SERVICE_ROLE_KEY` is configured only in server-side Vercel environment variables. It must never use a `VITE_` prefix.
5. Admin users may need to sign in again because persistent browser tokens are cleared and sessions are now tab-scoped.
6. CSP is report-only and has no centralized violation collector yet. Collect real browser violations before enforcing a restrictive CSP.
7. sessionStorage reduces persistence but is not HttpOnly; an XSS flaw could still access the active token.
8. The Vercel-provided `x-real-ip` behavior must be verified on the deployed project. If a proxy sits in front of Vercel, verify the actual trusted IP chain.
9. Confirm no external integrations outside this repository call the legacy `create_guest_order` RPC, directly read coupons, write analytics/abandoned checkouts, submit comments directly, or upload directly to the product-images bucket before applying permission-revocation migrations.

## 8. Deployment sequence

1. Review PR #54; keep it unmerged until staging verification is complete.
2. Create a Supabase staging project/database copy. Verify the current schema before applying anything; do not replay migrations 001–008 blindly.
3. Apply existing migrations 009 and 010, then new migrations 011–016 and 019 on staging. Migration 009 is required because the live project lacks coupon/analytics/abandoned-checkout tables and order coupon/source columns.
4. Configure staging `SUPABASE_SERVICE_ROLE_KEY`, `SITE_URL`, and a strong `TELEGRAM_WEBHOOK_SECRET`.
5. Deploy the PR to a Vercel Preview environment, not Production. Migration 013 must already be applied because the API rate limiter fails closed without it.
6. Verify guest checkout with manipulated client prices/subtotals, expired/inactive coupons, max discount, concurrent redemptions, stock races, same-key retries, and invalid idempotency reuse.
7. Verify admin login/authorization for admin, ordinary authenticated user, removed admin, and expired/revoked token; verify rate limits across separate Serverless instances and confirm 429/Retry-After.
8. Verify order tracking/receipt tokens, public table permissions, comments, Telegram invalid secrets/callbacks, WebP uploads (wrong signature/SVG/oversize), and security headers.
9. After the new code is live and smoke-tested, apply migrations 017, 018, and 020 to close direct public table/upload access and revoke the legacy checkout RPC.
10. Only after staging passes, repeat the phased sequence in production with explicit approval, then re-register Telegram webhook. Enable Supabase Auth leaked-password protection in the dashboard and monitor API errors, checkout results, rate-limit failures, and CSP reports.

## 9. Final assessment

The branch materially improves checkout integrity, coupon concurrency, serverless rate limiting, admin identity verification, public data access, upload validation, token persistence, dependency security, and baseline HTTP protections.

It is **not yet production-certified**. The most serious residual issue is the exposed order snapshot still present on public `main`/Git history. The new database protections are not active until migrations are applied. Staging and production security tests remain outstanding. No invented security score is assigned.
