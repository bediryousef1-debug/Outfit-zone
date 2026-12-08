import { createClient } from '@supabase/supabase-js';
import { timingSafeEqual } from 'node:crypto';

type BootstrapRequest = {
  method?: string;
  headers: Record<string, string | string[] | undefined>;
  socket: { remoteAddress?: string };
  body?: unknown;
};

type BootstrapResponse = {
  setHeader: (name: string, value: string) => void;
  status: (code: number) => BootstrapResponse;
  json: (body: Record<string, unknown>) => void;
};

const attempts = new Map<string, { count: number; resetAt: number }>();
const WINDOW_MS = 15 * 60 * 1000;
const MAX_ATTEMPTS = 5;

function safeSecretMatch(provided: string, expected: string): boolean {
  const a = Buffer.from(provided);
  const b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}

export default async function handler(req: BootstrapRequest, res: BootstrapResponse) {
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('X-Content-Type-Options', 'nosniff');

  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return res.status(405).json({ error: 'Method not allowed.' });
  }

  const forwardedFor = req.headers['x-forwarded-for'];
  const ip = String(forwardedFor || req.socket.remoteAddress || 'unknown').split(',')[0].trim();
  const now = Date.now();
  const current = attempts.get(ip);
  if (current && current.resetAt > now && current.count >= MAX_ATTEMPTS) {
    return res.status(429).json({ error: 'محاولات كثيرة. حاول مرة أخرى بعد 15 دقيقة.' });
  }
  if (!current || current.resetAt <= now) {
    attempts.set(ip, { count: 1, resetAt: now + WINDOW_MS });
  } else {
    current.count += 1;
  }

  const expectedSecret = process.env.ADMIN_BOOTSTRAP_SECRET || '';
  const supabaseUrl = process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL || '';
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY || '';

  if (expectedSecret.length < 32 || !supabaseUrl || !serviceRoleKey) {
    console.error('[Admin Bootstrap] Required server environment is not configured.');
    return res.status(503).json({ error: 'إنشاء حساب الأدمن غير مُفعّل حالياً. راجع إعدادات السيرفر.' });
  }

  const body = typeof req.body === 'string' ? (() => {
    try { return JSON.parse(req.body) as Record<string, unknown>; } catch { return {}; }
  })() : ((req.body || {}) as Record<string, unknown>);
  const email = String(body.email || '').trim().toLowerCase();
  const password = String(body.password || '');
  const inviteSecret = String(body.inviteSecret || '');

  if (!email || email.length > 254 || !/^[^\\s@]+@[^\\s@]+\\.[^\\s@]+$/.test(email)) {
    return res.status(400).json({ error: 'أدخل بريد إلكتروني صحيح.' });
  }
  if (password.length < 10 || password.length > 128) {
    return res.status(400).json({ error: 'كلمة المرور يجب أن تكون 10 أحرف على الأقل.' });
  }
  if (!inviteSecret || inviteSecret.length > 512 || !safeSecretMatch(inviteSecret, expectedSecret)) {
    return res.status(403).json({ error: 'كود الدعوة غير صحيح.' });
  }

  const adminClient = createClient(supabaseUrl, serviceRoleKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  let createdUserId: string | null = null;
  try {
    const { data, error } = await adminClient.auth.admin.createUser({
      email,
      password,
      email_confirm: true,
    });

    if (error || !data.user) {
      const duplicate = /already|registered|exists/i.test(error?.message || '');
      return res.status(duplicate ? 409 : 400).json({
        error: duplicate
          ? 'هذا البريد مسجل بالفعل. استخدم بريداً آخر.'
          : 'تعذر إنشاء الحساب. راجع البيانات وحاول مرة أخرى.',
      });
    }

    createdUserId = data.user.id;
    const { error: insertError } = await adminClient
      .from('admin_users')
      .insert({ user_id: data.user.id, email: data.user.email });

    if (insertError) {
      await adminClient.auth.admin.deleteUser(data.user.id);
      createdUserId = null;
      console.error('[Admin Bootstrap] Could not grant admin role:', insertError.message);
      return res.status(500).json({ error: 'تم رفض إنشاء صلاحية الأدمن. لم يتم الاحتفاظ بالحساب.' });
    }

    return res.status(201).json({ success: true, message: 'تم إنشاء حساب الأدمن بنجاح.' });
  } catch (error) {
    if (createdUserId) {
      await adminClient.auth.admin.deleteUser(createdUserId).catch(() => undefined);
    }
    console.error('[Admin Bootstrap] Unexpected error:', error);
    return res.status(500).json({ error: 'حدث خطأ أثناء إنشاء الحساب. حاول مرة أخرى.' });
  }
}
