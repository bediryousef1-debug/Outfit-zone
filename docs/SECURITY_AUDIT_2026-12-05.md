# Outfit Zone Security Audit — 2026-12-05

## Scope and evidence

Repository: `bediryousef1-debug/Outfit-zone`  
Baseline: `main` at `d0aad7e0c3ef01b0ad1cc0255f6e26824d8e33f6`  
Working branch: `security-hardening-2026-12-05`  
Safety branch: `pre-security-hardening-2026-12-05`

This audit used the GitHub repository contents and commit history. It did not have access to a local checkout, the Vercel project environment, production Supabase credentials, or a staging database. Findings below distinguish code-confirmed behavior from runtime items that remain unverified.

## Confirmed findings

### OZ-SEC-001 — Customer PII and receipt secrets committed to a public repository
- Severity: **Critical**
- Affected file: `data/orders.json`
- Root cause: a runtime JSON order snapshot was tracked in a public Git repository.
- Evidence: the file contained a real order record with customer name, phone, address, public token, and receipt token.
- Remediation in this branch: deleted `data/orders.json`; added `/data/*.json` to `.gitignore`.
- Remaining risk: deletion from the current branch does not remove prior Git history or existing public forks/caches. Rotate/invalidate the exposed receipt/public tokens where possible and consider history rewriting only after explicit authorization and coordination.

### OZ-SEC-002 — Checkout coupon discount trusts browser-derived item totals
- Severity: **High**
- Affected file/function: `server.ts`, `POST /api/orders`
- Root cause: `enrichedItems` carries client-provided `unit_price` and `line_total`; `computedItemsSubtotal` is derived from those values and used to calculate `couponDiscountAmount`. The PostgreSQL `create_guest_order()` RPC separately calculates the actual subtotal from database product prices, but the server applies the earlier discount to the RPC result afterward.
- Exploitation scenario: a caller can inflate submitted line totals to obtain an excessive percentage discount; the discount can exceed the authoritative product subtotal.
- Status: **Not fixed in this branch.** It requires a coordinated transactional checkout RPC and a matching server contract. Do not deploy checkout as fully secured until this is addressed.

### OZ-SEC-003 — Coupon redemption is not atomic with order creation
- Severity: **High**
- Affected file/function: `server.ts`, `POST /api/orders`; `supabase/migrations/009_order_enhancements_coupons_analytics.sql`
- Root cause: order creation, order discount metadata update, and coupon `used_count` increment are separate operations. The usage count is read before order creation and later written as an absolute value, so concurrent redemptions can race. Failures in the later updates are logged but do not roll back the order.
- Status: **Not fixed in this branch.** Requires a single PostgreSQL transaction with a locked coupon row and order insertion in the same RPC.

### OZ-SEC-004 — Login throttling is process-local and trusts the first forwarded IP
- Severity: **High**
- Affected file/function: `server.ts`, `adminLoginAttempts`, `getClientIp()`, `POST /api/admin/login`
- Root cause: attempts are stored in a JavaScript `Map`, which is not shared between Vercel Serverless instances. The implementation reads the first `X-Forwarded-For` value, which should not be treated as trustworthy without a verified proxy chain.
- Status: **Not fixed in this branch.** Needs shared atomic storage and a verified Vercel client-IP extraction strategy.

### OZ-SEC-005 — Public health endpoint disclosed operational details
- Severity: **Medium**
- Affected file/function: `server.ts`, `GET /api/health`
- Root cause: response exposed Supabase configuration state, Telegram configuration state, and order/customer counts.
- Remediation in this branch: response now contains only `status` and `timestamp`, with `Cache-Control: no-store`.

### OZ-SEC-006 — Telegram webhook accepted derived fallback secrets and could fail open
- Severity: **High**
- Affected file/function: `server.ts`, `getTelegramWebhookSecret()`, Telegram webhook POST route
- Root cause: secret was derived from the bot token or a predictable fallback; validation was conditional on the bot token being present.
- Remediation in this branch: removed derived fallback; webhook returns 503 if the bot token or explicit `TELEGRAM_WEBHOOK_SECRET` is absent; validates the supplied secret using a constant-time comparison.

### OZ-SEC-007 — Excessive JSON request body limit
- Severity: **Low**
- Affected file: `server.ts`
- Root cause: Express JSON parser allowed 10 MB for all JSON requests.
- Remediation in this branch: reduced the global JSON limit to 1 MB. If a legitimate endpoint needs larger bodies, introduce a narrowly scoped parser rather than increasing the global limit.

### OZ-SEC-008 — Baseline HTTP security headers were missing from Vercel configuration
- Severity: **Medium**
- Affected file: `vercel.json`
- Remediation in this branch: added HSTS, nosniff, Referrer-Policy, frame denial, and a restrictive Permissions-Policy.
- Remaining risk: CSP is intentionally not enforced yet. A complete source inventory and Report-Only telemetry are needed to avoid breaking Supabase, Google Fonts, analytics, image delivery, or animations.

## SQL hardening added (not applied)

### `supabase/migrations/011_security_definer_search_path.sql`
- Sets explicit search paths on every SECURITY DEFINER function identified in the migration history: `public.is_admin()`, `public.create_guest_order(...)`, `public.get_guest_order_receipt(...)`, `public.admin_save_product(...)`, `public.admin_set_order_status(...)`, and `public.generate_order_number()`.
- Removes implicit `PUBLIC` EXECUTE grants and re-grants the required roles, including `service_role` for server-side RPC use.
- Additive permission/function configuration only; no application data is deleted or rewritten.
- **Not applied to production.** Review and apply only after testing against a staging copy of the actual production schema.

## Files changed in this branch

- `.gitignore`
- `server.ts`
- `vercel.json`
- Deleted `data/orders.json`
- Added `supabase/migrations/011_security_definer_search_path.sql`
- Added this audit report.

## Not yet verified / remaining work

1. Atomic checkout and coupon redemption, including authoritative discount calculation and discount caps.
2. Idempotency keys and duplicate order retry protection.
3. Shared distributed rate limiting for all public/sensitive routes.
4. Full API schema validation, cart item/quantity bounds, and route-specific body limits.
5. Full admin route and IDOR review under live auth/RLS conditions.
6. Full RLS/table/view/function/Storage policy audit against the deployed database, including `site-images`.
7. Image upload validation at the trust boundary. The browser currently re-encodes selected files to WebP, but browser-side checks are not a substitute for server/storage-side controls.
8. CSP Report-Only rollout and production header verification.
9. Dependency vulnerability audit and static security analysis.
10. TypeScript, production build, automated tests, SQL validation, and API regression tests.

## Test status

- **TypeScript check:** Passed in GitHub Actions on the current PR head commit `0941ba37f163e983d97372cd9bdd66c7ebc74b85`.
- **Production build:** Passed in GitHub Actions on the current PR head commit.
- **SEO branch validation / SEO build validation:** In progress at the time of this report update.
- **Static repository assertions:** 9/9 passed for the implemented body limit, health response, Telegram fail-closed behavior, timing-safe comparison, Vercel headers, runtime-data ignore rule, SQL grant/search-path declarations, and removal of the tracked orders snapshot.
- **Automated security/API tests:** Not run; no test suite execution was performed for attack scenarios.
- **Dependency vulnerability audit:** Not run.
- **SQL migration execution/validation:** Not run against PostgreSQL or staging.
- **Production response-header verification:** Not completed; the production endpoint was not accessible through the available read-only web inspection path.

Only the TypeScript check and production build are claimed as passed.

## Deployment guidance

- Do not merge/deploy this branch as a complete security remediation.
- Do not apply migration 011 to production until it has been validated on staging and function execution has been tested using anon, authenticated, and service_role.
- Configure a long random `TELEGRAM_WEBHOOK_SECRET` in Vercel Production before deploying the webhook change, then re-register the Telegram webhook with the same secret.
- Treat the historical order tokens as exposed. Remove sensitive data from Git history only with explicit authorization and coordinated force-push; rotate/invalidate the exposed tokens independently.
- Complete OZ-SEC-002, OZ-SEC-003, and OZ-SEC-004 before representing checkout and API abuse protections as production-ready.
