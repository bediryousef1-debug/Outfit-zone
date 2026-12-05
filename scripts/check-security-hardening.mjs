import { readFileSync } from 'node:fs';

const required = [
  ['server.ts', [
    ['atomic checkout RPC', "rpc('create_guest_order_atomic'"],
    ['shared rate limiter', "consume_api_rate_limit"],
    ['global API rate limit', "app.use('/api'"],
    ['trusted Vercel client IP', "req.headers['x-real-ip']"],
    ['no forwarded-for trust', null],
    ['Telegram constant-time comparison', 'crypto.timingSafeEqual'],
    ['minimal public health endpoint', "res.json({\n      status: 'ok',\n      timestamp: new Date().toISOString(),"],
    ['server-side image validation', "sharp(imageBuffer, { limitInputPixels: 40000000 })"],
    ['rate-limited public comments', "'/api/product-comments'"],
  ]],
  ['src/pages/CheckoutPage.tsx', [
    ['checkout sends variant IDs', 'variant_id: item.variantId'],
    ['checkout sends quantities', 'quantity: item.quantity'],
    ['checkout does not send browser prices', null],
  ]],
  ['src/pages/CheckoutPage.tsx', [
    ['coupon preview sends variant IDs', "api.validateCoupon(clean, items.map((item) => ({ variant_id: item.variantId"],
  ]],
  ['src/services/api.ts', [
    ['coupon preview sends item IDs not subtotal', 'items,\n        phone: phone?.trim() || undefined'],
  ]],
  ['src/services/api.ts', [
    ['checkout idempotency header', "'Idempotency-Key': idempotencyKey"],
    ['stable session idempotency', 'outfit-zone.checkout-idempotency.v1'],
  ]],
  ['src/context/AdminAuthContext.tsx', [
    ['admin login uses server endpoint', "fetch('/api/admin/login'"],
    ['no direct password auth bypass', null],
  ]],
  ['src/services/api.ts', [
    ['receipt lookup uses server API', "${API_BASE}/orders/lookup/"],
    ['receipt lookup avoids direct Supabase RPC', null],
  ]],
  ['server.ts', [
    ['admin login returns refresh token', 'refresh_token: authData.session.refresh_token'],
  ]],
  ['supabase/migrations/012_atomic_checkout_coupon_idempotency.sql', [
    ['idempotency unique index', 'idx_orders_idempotency_key'],
    ['same-key transaction lock', 'pg_advisory_xact_lock'],
    ['inventory row locking', 'FOR UPDATE OF pv'],
    ['coupon row locking', 'FOR UPDATE;'],
    ['discount capped by subtotal', 'least(greatest(v_discount, 0), v_subtotal)'],
    ['atomic RPC service-role only', 'TO service_role'],
  ]],
  ['supabase/migrations/013_shared_api_rate_limits.sql', [
    ['shared rate-limit table', 'CREATE TABLE IF NOT EXISTS public.api_rate_limits'],
    ['atomic upsert', 'ON CONFLICT (bucket, subject_hash) DO UPDATE'],
    ['rate limit RPC', 'public.consume_api_rate_limit'],
    ['rate limit service-role only', 'TO service_role'],
  ]],
  ['supabase/migrations/015_public_comment_submission_hardening.sql', [
  ]],
  ['supabase/migrations/016_admin_identity_binding.sql', [
    ['admin ID backfill', 'SET user_id = u.id'],
    ['admin auth user ID check', 'au.user_id = auth.uid()'],
    ['legacy email only when unlinked', 'au.user_id IS NULL'],
  ]],
  ['supabase/migrations/017_close_direct_public_table_access.sql', [
    ['public coupon policy removed', 'DROP POLICY IF EXISTS "Public read active coupons"'],
    ['public analytics insert revoked', 'REVOKE INSERT ON TABLE public.analytics_events FROM anon, authenticated'],
    ['public abandoned checkout insert revoked', 'REVOKE INSERT ON TABLE public.abandoned_checkouts FROM anon, authenticated'],
  ]],
  ['supabase/migrations/018_server_only_product_image_uploads.sql', [
    ['direct image upload policy removed', 'DROP POLICY IF EXISTS "Admins can upload site images"'],
    ['direct image update policy removed', 'DROP POLICY IF EXISTS "Admins can update site images"'],
  ]],
  ['supabase/migrations/020_post_deployment_access_lockdown.sql', [
    ['legacy checkout RPC revoked after deployment', 'REVOKE ALL ON FUNCTION public.create_guest_order'],
    ['direct receipt RPC revoked after deployment', 'REVOKE ALL ON FUNCTION public.get_guest_order_receipt'],
    ['anonymous comment insert revoked', 'REVOKE INSERT ON TABLE public.product_comments FROM anon'],
    ['anonymous review insert revoked', 'REVOKE INSERT ON TABLE public.product_reviews FROM anon'],
    ['customer comment policy removed', 'DROP POLICY IF EXISTS "Customers can submit product comments"'],
  ]],
];

const failures = [];
for (const [file, checks] of required) {
  const content = readFileSync(file, 'utf8');
  for (const [label, snippet] of checks) {
    if (snippet && !content.includes(snippet)) failures.push(`${file}: missing ${label}`);
    if (
      label === 'no forwarded-for trust' &&
      (content.includes("req.headers['x-forwarded-for']") ||
        content.includes('req.headers["x-forwarded-for"]') ||
        content.includes("req.get('x-forwarded-for')"))
    ) {
      failures.push(`${file}: unexpected forwarded-for header trust`);
    }
    if (label === 'no direct password auth bypass' && content.includes('signInWithPassword')) {
      failures.push(`${file}: admin password auth bypasses the shared rate limiter`);
    }
    if (label === 'receipt lookup avoids direct Supabase RPC' && content.includes("supabase.rpc(\n          'get_guest_order_receipt'")) {
      failures.push(`${file}: receipt lookup bypasses the rate-limited server API`);
    }
    if (label === 'checkout does not send browser prices') {
      const start = content.indexOf('items: items.map((item)');
      const end = content.indexOf('})),', start);
      const block = start >= 0 && end > start ? content.slice(start, end) : '';
      if (!block || /unit_price|line_total|subtotal|discount|shipping_fee/.test(block)) {
        failures.push(`${file}: checkout payload contains client-calculated money fields`);
      }
    }
  }
}

if (failures.length) {
  console.error('Security hardening regression check failed:');
  for (const failure of failures) console.error(`- ${failure}`);
  process.exit(1);
}

console.log('Security hardening regression check passed.');
