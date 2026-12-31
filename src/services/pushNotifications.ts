/**
 * Desktop push notifications for new orders (Web Push / VAPID).
 *
 * The store already tells the owner about a new order through Telegram. This
 * adds the browser's own notification: a Windows toast from Chrome or Edge,
 * delivered through the browser's push service while the browser is running,
 * with no paid service involved.
 *
 * The VAPID keypair is generated once and kept in Supabase (table `push_config`,
 * service-role only). It is never put in the repository, which is public.
 */

import { generateVAPIDKeys, sendNotification, setVapidDetails } from 'web-push';
import type { SupabaseClient } from '@supabase/supabase-js';
import type { Express, Request, Response, NextFunction } from 'express';

const CONFIG_ROW_ID = 'vapid';
const DEFAULT_SUBJECT =
  process.env.PUSH_VAPID_SUBJECT?.trim() || 'mailto:outfitzone.eg@gmail.com';

export interface VapidConfig {
  publicKey: string;
  privateKey: string;
  subject: string;
}

export interface OrderPushPayload {
  order_number: string;
  customer_name: string;
  phone?: string;
  governorate?: string;
  city?: string;
  address?: string;
  notes?: string | null;
  total: number;
  subtotal?: number;
  shipping_fee?: number;
  discount_amount?: number;
  coupon_code?: string | null;
  items?: any[];
}

interface StoredSubscription {
  id: string;
  endpoint: string;
  p256dh: string;
  auth: string;
}

// One server instance reuses the keypair it already read; a cold start reads it
// again from the database.
let cachedConfig: VapidConfig | null = null;

export async function getVapidConfig(
  supabase: SupabaseClient | null
): Promise<VapidConfig | null> {
  if (cachedConfig) return cachedConfig;
  if (!supabase) return null;

  try {
    const { data, error } = await supabase
      .from('push_config')
      .select('public_key, private_key, subject')
      .eq('id', CONFIG_ROW_ID)
      .maybeSingle();

    if (error) {
      console.error('[Push] Could not read the VAPID configuration:', error.message);
      return null;
    }

    if (data?.public_key && data?.private_key) {
      cachedConfig = {
        publicKey: data.public_key as string,
        privateKey: data.private_key as string,
        subject: (data.subject as string) || DEFAULT_SUBJECT,
      };
      return cachedConfig;
    }

    // First use: create the keypair once. Two instances starting together both
    // try to insert; the primary key makes one of them lose, and the loser reads
    // back the winner's row so every subscriber is bound to the same key.
    const generated = generateVAPIDKeys();
    const { error: insertError } = await supabase.from('push_config').insert({
      id: CONFIG_ROW_ID,
      public_key: generated.publicKey,
      private_key: generated.privateKey,
      subject: DEFAULT_SUBJECT,
    });

    if (insertError) {
      const { data: existing } = await supabase
        .from('push_config')
        .select('public_key, private_key, subject')
        .eq('id', CONFIG_ROW_ID)
        .maybeSingle();

      if (existing?.public_key && existing?.private_key) {
        cachedConfig = {
          publicKey: existing.public_key as string,
          privateKey: existing.private_key as string,
          subject: (existing.subject as string) || DEFAULT_SUBJECT,
        };
        return cachedConfig;
      }

      console.error('[Push] Could not store the VAPID configuration:', insertError.message);
      return null;
    }

    cachedConfig = {
      publicKey: generated.publicKey,
      privateKey: generated.privateKey,
      subject: DEFAULT_SUBJECT,
    };
    return cachedConfig;
  } catch (error: any) {
    console.error('[Push] VAPID configuration error:', error?.message || error);
    return null;
  }
}

export async function countPushSubscriptions(
  supabase: SupabaseClient | null
): Promise<number> {
  if (!supabase) return 0;
  try {
    const { count, error } = await supabase
      .from('push_subscriptions')
      .select('id', { count: 'exact', head: true });
    if (error) return 0;
    return count || 0;
  } catch {
    return 0;
  }
}

export async function savePushSubscription(
  supabase: SupabaseClient | null,
  subscription: any,
  adminUserId: string | null,
  userAgent: string | null
): Promise<boolean> {
  if (!supabase) return false;

  const endpoint = typeof subscription?.endpoint === 'string' ? subscription.endpoint.trim() : '';
  const p256dh = typeof subscription?.keys?.p256dh === 'string' ? subscription.keys.p256dh : '';
  const auth = typeof subscription?.keys?.auth === 'string' ? subscription.keys.auth : '';

  if (!endpoint || !p256dh || !auth) return false;

  try {
    const { error } = await supabase.from('push_subscriptions').upsert(
      {
        endpoint,
        p256dh,
        auth,
        admin_user_id: adminUserId,
        user_agent: userAgent,
        failure_count: 0,
        last_seen_at: new Date().toISOString(),
      },
      { onConflict: 'endpoint' }
    );

    if (error) {
      console.error('[Push] Could not save the subscription:', error.message);
      return false;
    }
    return true;
  } catch (error: any) {
    console.error('[Push] Subscription save failed:', error?.message || error);
    return false;
  }
}

export async function deletePushSubscription(
  supabase: SupabaseClient | null,
  endpoint: string
): Promise<boolean> {
  if (!supabase || !endpoint) return false;
  try {
    const { error } = await supabase
      .from('push_subscriptions')
      .delete()
      .eq('endpoint', endpoint);
    if (error) {
      console.error('[Push] Could not delete the subscription:', error.message);
      return false;
    }
    return true;
  } catch (error: any) {
    console.error('[Push] Subscription delete failed:', error?.message || error);
    return false;
  }
}

function formatMoney(value: number): string {
  const rounded = Math.round(Number(value) || 0);
  return `${rounded.toLocaleString('en-US')} جنيه`;
}

function buildOrderNotification(order: OrderPushPayload) {
  const itemCount = (order.items || []).reduce(
    (sum: number, item: any) => sum + (Number(item?.quantity) || 1),
    0
  );
  const place = [order.city, order.governorate].filter(Boolean).join(' - ');
  const parts = [
    order.customer_name || 'عميل',
    formatMoney(order.total),
  ];
  if (place) parts.push(place);
  if (itemCount > 0) parts.push(`${itemCount} قطعة`);

  return {
    title: `طلب جديد ${order.order_number}`,
    body: parts.join(' · '),
    tag: `oz-order-${order.order_number}`,
    url: '/admin/orders',
    orderNumber: order.order_number,
  };
}

/**
 * Send the new-order notification to every device subscribed to it.
 * Best effort: any failure is logged and swallowed, because an order must never
 * fail or be delayed by a notification problem.
 */
export async function sendOrderPushNotification(
  supabase: SupabaseClient | null,
  order: OrderPushPayload
): Promise<{ sent: number; failed: number }> {
  const result = { sent: 0, failed: 0 };
  if (!supabase) return result;

  try {
    const config = await getVapidConfig(supabase);
    if (!config) return result;

    const { data: subscriptions, error } = await supabase
      .from('push_subscriptions')
      .select('id, endpoint, p256dh, auth');

    if (error) {
      console.error('[Push] Could not read subscriptions:', error.message);
      return result;
    }

    const list = (subscriptions || []) as StoredSubscription[];
    if (!list.length) return result;

    setVapidDetails(config.subject, config.publicKey, config.privateKey);
    const payload = JSON.stringify(buildOrderNotification(order));

    await Promise.all(
      list.map(async (sub) => {
        try {
          await sendNotification(
            { endpoint: sub.endpoint, keys: { p256dh: sub.p256dh, auth: sub.auth } },
            payload,
            { TTL: 900, urgency: 'high' }
          );
          result.sent += 1;
          await supabase
            .from('push_subscriptions')
            .update({ last_success_at: new Date().toISOString(), failure_count: 0 })
            .eq('id', sub.id);
        } catch (error: any) {
          result.failed += 1;
          const statusCode = Number(error?.statusCode) || 0;

          // 404/410 means the browser dropped this subscription for good.
          if (statusCode === 404 || statusCode === 410) {
            await supabase.from('push_subscriptions').delete().eq('id', sub.id);
          } else {
            console.error(
              `[Push] Delivery failed (HTTP ${statusCode || 'n/a'}):`,
              error?.body || error?.message || error
            );
          }
        }
      })
    );

    console.log(
      `[Push] Order ${order.order_number}: ${result.sent} delivered, ${result.failed} failed.`
    );
    return result;
  } catch (error: any) {
    console.error('[Push] Order notification error:', error?.message || error);
    return result;
  }
}

/**
 * Admin endpoints for the notification card in the dashboard.
 */
export function registerPushRoutes(
  app: Express,
  requireAdmin: (req: Request, res: Response, next: NextFunction) => any,
  supabase: SupabaseClient | null
): void {
  app.get('/api/admin/push/status', requireAdmin, async (_req: Request, res: Response) => {
    const config = await getVapidConfig(supabase);
    if (!config) {
      return res.status(503).json({
        error: 'تعذر تجهيز إشعارات المتصفح. راجع إعدادات قاعدة البيانات.',
      });
    }
    const devices = await countPushSubscriptions(supabase);
    return res.json({ publicKey: config.publicKey, devices });
  });

  app.post('/api/admin/push/subscribe', requireAdmin, async (req: Request, res: Response) => {
    const adminUser = (req as any).adminUser;
    const saved = await savePushSubscription(
      supabase,
      req.body?.subscription ?? req.body,
      adminUser?.user_id || null,
      (req.headers['user-agent'] as string) || null
    );
    if (!saved) {
      return res.status(400).json({ error: 'تعذر حفظ جهاز الإشعارات.' });
    }
    const devices = await countPushSubscriptions(supabase);
    return res.json({ ok: true, devices });
  });

  app.post('/api/admin/push/unsubscribe', requireAdmin, async (req: Request, res: Response) => {
    const endpoint = typeof req.body?.endpoint === 'string' ? req.body.endpoint : '';
    if (!endpoint) {
      return res.status(400).json({ error: 'الجهاز غير محدد.' });
    }
    await deletePushSubscription(supabase, endpoint);
    const devices = await countPushSubscriptions(supabase);
    return res.json({ ok: true, devices });
  });

  app.post('/api/admin/push/test', requireAdmin, async (_req: Request, res: Response) => {
    const result = await sendOrderPushNotification(supabase, {
      order_number: 'TEST',
      customer_name: 'إشعار تجريبي',
      governorate: 'اختبار الإعداد',
      total: 0,
      items: [],
    });
    if (!result.sent && !result.failed) {
      return res.status(409).json({
        error: 'مفيش جهاز مفعّل على الإشعارات لسه. فعّل الإشعارات على الكمبيوتر الأول.',
        devices: 0,
      });
    }
    return res.json({ ok: result.sent > 0, ...result });
  });
}
