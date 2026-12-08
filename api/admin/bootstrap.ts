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
  const anonKey = process.env.SUPABASE_ANON_KEY || process.env.VITE_SUPABASE_ANON_KEY || process.env.VITE_SUPABASE_PUBLISHABLE_KEY || '';

  if (expectedSecret.length < 32 || !supabaseUrl || !serviceRoleKey || !anonKey) {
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
  if (!password || password.length > 128) {
    return res.status(400).json({ error: 'أدخل كلمة المرور الحالية.' });
  }
  if (!inviteSecret || inviteSecret.length > 512 || !safeSecretMatch(inviteSecret, expectedSecret)) {
    return res.status(403).json({ error: 'كود الدعوة غير صحيح.' });
  }

  const adminClient = createClient(supabaseUrl, serviceRoleKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  let createdUserId: string | null = null;
  try {
    // Find an existing Auth account first. Never promote by email alone:
    // verify the submitted password against Supabase Auth before granting admin.
    let existingUser: { id: string; email?: string } | null = null;
    for (let page = 1; page <= 20; page += 1) {
      const { data, error } = await adminClient.auth.admin.listUsers({ page, perPage: 1000 });
      if (error) throw error;
      existingUser = data.users.find((user) => user.email?.toLowerCase() === email) || null;
      if (existingUser || data.users.length < 1000) break;
    }

    let userId: string;
    let userEmail: string;
    let createdNewAccount = false;

    if (existingUser) {
      const verifier = createClient(supabaseUrl, anonKey, {
        auth: { persistSession: false, autoRefreshToken: false },
      });
      const { data: verified, error: verifyError } = await verifier.auth.signInWithPassword({ email, password });
      if (verifyError || !verified.user || verified.user.id !== existingUser.id) {
        return res.status(401).json({ error: 'كلمة المرور غير صحيحة لهذا الحساب.' });
      }
      userId = existingUser.id;
      userEmail = existingUser.email || email;
    } else {
      if (password.length < 10) {
        return res.status(400).json({ error: 'لإنشاء حساب جديد، كلمة المرور يجب أن تكون 10 أحرف على الأقل.' });
      }
      const { data, error } = await adminClient.auth.admin.createUser({
        email,
        password,
        email_confirm: true,
      });
      if (error || !data.user) {
        return res.status(400).json({ error: 'تعذر إنشاء الحساب. راجع البيانات وحاول مرة أخرى.' });
      }
      userId = data.user.id;
      userEmail = data.user.email || email;
      createdUserId = userId;
      createdNewAccount = true;
    }

    const { error: insertError } = await adminClient
      .from('admin_users')
      .upsert({ user_id: userId, email: userEmail }, { onConflict: 'user_id', ignoreDuplicates: true });

    if (insertError) {
      if (createdNewAccount) await adminClient.auth.admin.deleteUser(userId);
      createdUserId = null;
      console.error('[Admin Bootstrap] Could not grant admin role:', insertError.message);
      return res.status(500).json({ error: 'تعذر منح صلاحية الأدمن. لم يتم تغيير الحساب.' });
    }

    return res.status(200).json({
      success: true,
      message: existingUser ? 'تم ترقية حسابك الحالي إلى أدمن بنجاح.' : 'تم إنشاء حساب الأدمن بنجاح.',
    });
  } catch (error) {
    if (createdUserId) {
      await adminClient.auth.admin.deleteUser(createdUserId).catch(() => undefined);
    }
    console.error('[Admin Bootstrap] Unexpected error:', error);
    return res.status(500).json({ error: 'حدث خطأ أثناء تجهيز حساب الأدمن. حاول مرة أخرى.' });
  }
}
