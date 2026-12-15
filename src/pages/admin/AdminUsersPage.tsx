import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { RefreshCw, ShieldCheck, Shield, UserRound, UserPlus, Search, Trash2 } from 'lucide-react';
import { supabase } from '../../lib/supabase';

type Account = {
  id: string;
  email: string;
  name?: string;
  phone?: string;
  created_at: string;
  last_sign_in_at?: string | null;
  email_confirmed?: boolean;
  role: 'admin' | 'user';
  order_count?: number;
  total_spent?: number;
  last_order_at?: string | null;
  balance?: number | null;
  status?: string;
};

type Filter = 'all' | 'admin' | 'buyers';

export const AdminUsersPage: React.FC = () => {
  const [accounts, setAccounts] = useState<Account[]>([]);
  const [email, setEmail] = useState('');
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState<Filter>('all');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [currentUserId, setCurrentUserId] = useState('');
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');

  const request = useCallback(async (url: string, init: RequestInit = {}) => {
    if (!supabase) throw new Error('اتصال قاعدة البيانات غير متاح.');
    const { data: { session } } = await supabase.auth.getSession();
    if (!session?.access_token) throw new Error('انتهت جلسة الدخول. سجل الدخول مرة أخرى.');
    const response = await fetch(url, {
      ...init,
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${session.access_token}`,
        ...(init.headers || {}),
      },
    });
    const result = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(result.error || 'حدث خطأ أثناء تنفيذ الطلب.');
    return result;
  }, []);

  const loadAccounts = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      if (supabase) {
        const { data: { user } } = await supabase.auth.getUser();
        setCurrentUserId(user?.id || '');
      }
      const result = await request('/api/admin/users');
      setAccounts(result.users || []);
    } catch (err: any) {
      setError(err?.message || 'تعذر تحميل المستخدمين.');
    } finally {
      setLoading(false);
    }
  }, [request]);

  useEffect(() => { void loadAccounts(); }, [loadAccounts]);

  const filtered = useMemo(() => {
    const term = search.trim().toLowerCase();
    return accounts.filter((account) => {
      if (filter === 'admin' && account.role !== 'admin') return false;
      if (filter === 'buyers' && !(account.order_count && account.order_count > 0)) return false;
      if (!term) return true;
      return [account.email, account.name, account.phone]
        .filter(Boolean)
        .some((value) => String(value).toLowerCase().includes(term));
    });
  }, [accounts, search, filter]);

  const addAdmin = async (event: React.FormEvent) => {
    event.preventDefault();
    setSaving(true);
    setError('');
    setMessage('');
    try {
      const result = await request('/api/admin/users/admin', {
        method: 'POST',
        body: JSON.stringify({ email }),
      });
      setMessage(result.message || 'تمت إضافة الأدمن.');
      setEmail('');
      await loadAccounts();
    } catch (err: any) {
      setError(err?.message || 'تعذرت إضافة الأدمن.');
    } finally {
      setSaving(false);
    }
  };

  const removeAdmin = async (account: Account) => {
    if (!window.confirm(`هل تريد إزالة صلاحية الأدمن من ${account.email}؟ لن يتم حذف الحساب.`)) return;
    setActiveId(account.id);
    setError('');
    setMessage('');
    try {
      const result = await request(`/api/admin/users/${encodeURIComponent(account.id)}/admin`, { method: 'DELETE' });
      setMessage(result.message || 'تمت إزالة صلاحية الأدمن.');
      await loadAccounts();
    } catch (err: any) {
      setError(err?.message || 'تعذرت إزالة الصلاحية.');
    } finally {
      setActiveId(null);
    }
  };

  const admins = accounts.filter((account) => account.role === 'admin').length;

  return (
    <div className="space-y-6" dir="rtl">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-white">إدارة المستخدمين والصلاحيات</h1>
          <p className="mt-1 text-sm text-neutral-400">إدارة صلاحيات الأدمن ومراجعة الحسابات المسجلة.</p>
        </div>
        <button type="button" onClick={() => void loadAccounts()} disabled={loading}
          className="inline-flex items-center gap-2 rounded-lg border border-neutral-700 bg-neutral-900 px-3 py-2 text-sm text-neutral-200 hover:bg-neutral-800 disabled:opacity-50">
          <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} /> تحديث القائمة
        </button>
      </div>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <div className="rounded-xl border border-neutral-800 bg-neutral-900/70 p-4">
          <div className="flex items-center gap-2 text-sm text-neutral-400"><UserRound className="h-4 w-4" /> إجمالي الحسابات</div>
          <div className="mt-2 text-2xl font-bold text-white">{accounts.length}</div>
        </div>
        <div className="rounded-xl border border-neutral-800 bg-neutral-900/70 p-4">
          <div className="flex items-center gap-2 text-sm text-neutral-400"><ShieldCheck className="h-4 w-4" /> الأدمن</div>
          <div className="mt-2 text-2xl font-bold text-white">{admins}</div>
        </div>
        <div className="rounded-xl border border-neutral-800 bg-neutral-900/70 p-4">
          <div className="flex items-center gap-2 text-sm text-neutral-400"><UserRound className="h-4 w-4" /> عندهم طلبات</div>
          <div className="mt-2 text-2xl font-bold text-white">{accounts.filter((account) => (account.order_count ?? 0) > 0).length}</div>
        </div>
      </div>

      <section className="rounded-xl border border-neutral-800 bg-neutral-900/60 p-4 sm:p-5">
        <div className="mb-3 flex items-center gap-2 text-white"><UserPlus className="h-5 w-5" /><h2 className="font-bold">إضافة أدمن</h2></div>
        <p className="mb-4 text-sm text-neutral-400">أدخل بريد حساب مسجل بالفعل في الموقع. لن يتم إنشاء حساب جديد أو إرسال كلمة مرور.</p>
        <form onSubmit={addAdmin} className="flex flex-col gap-2 sm:flex-row">
          <input type="email" required value={email} onChange={(event) => setEmail(event.target.value)}
            placeholder="user@example.com" dir="ltr"
            className="min-w-0 flex-1 rounded-lg border border-neutral-700 bg-black/40 px-3 py-2.5 text-left text-sm text-white outline-none focus:border-neutral-400" />
          <button type="submit" disabled={saving || !email.trim()}
            className="inline-flex items-center justify-center gap-2 rounded-lg bg-white px-4 py-2.5 text-sm font-bold text-black hover:bg-neutral-200 disabled:opacity-50">
            <UserPlus className="h-4 w-4" /> {saving ? 'جارٍ الإضافة...' : 'إضافة صلاحية أدمن'}
          </button>
        </form>
      </section>

      {error && <div role="alert" className="rounded-lg border border-red-900 bg-red-950/40 px-4 py-3 text-sm text-red-200">{error}</div>}
      {message && <div role="status" className="rounded-lg border border-emerald-900 bg-emerald-950/30 px-4 py-3 text-sm text-emerald-200">{message}</div>}

      <section className="overflow-hidden rounded-xl border border-neutral-800 bg-neutral-900/60">
        <div className="flex flex-col gap-3 border-b border-neutral-800 p-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="font-bold text-white">الحسابات المسجلة</h2>
            <p className="mt-1 text-xs text-neutral-400">الأدمن والمستخدمون العاديون مع نوع كل حساب.</p>
          </div>
          <div className="relative w-full sm:max-w-xs">
            <Search className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-neutral-500" />
            <input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="بحث بالبريد أو الاسم أو الهاتف"
              className="w-full rounded-lg border border-neutral-700 bg-black/40 py-2 pr-9 pl-3 text-sm text-white outline-none focus:border-neutral-400" />
          </div>
        </div>
        <div className="flex flex-wrap gap-2 border-b border-neutral-800 px-4 py-3">
          {([['all', 'الكل'], ['admin', 'الأدمن'], ['buyers', 'عندهم طلبات']] as [Filter, string][]).map(([key, label]) => (
            <button key={key} type="button" onClick={() => setFilter(key)}
              className={`rounded-lg border px-3 py-1.5 text-xs font-semibold ${filter === key ? 'border-white bg-white text-black' : 'border-neutral-700 bg-neutral-900 text-neutral-300 hover:bg-neutral-800'}`}>
              {label}
            </button>
          ))}
        </div>
        {loading ? (
          <div className="p-8 text-center text-sm text-neutral-400">جارٍ تحميل الحسابات...</div>
        ) : filtered.length === 0 ? (
          <div className="p-8 text-center text-sm text-neutral-400">{accounts.length ? 'لا توجد نتائج مطابقة.' : 'لا توجد حسابات لعرضها.'}</div>
        ) : (
          <div className="divide-y divide-neutral-800">
            {filtered.map((account) => (
              <div key={account.id} className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span dir="ltr" className="break-all text-left text-sm font-medium text-white">{account.email || 'بدون بريد إلكتروني'}</span>
                    {account.name && <span className="text-sm text-neutral-300">· {account.name}</span>}
                  </div>
                  <div className="mt-1 flex flex-wrap gap-x-4 gap-y-1 text-xs text-neutral-500">
                    <span>تاريخ التسجيل: {account.created_at ? new Date(account.created_at).toLocaleDateString('ar-EG') : 'غير متاح'}</span>
                    {account.phone && <span dir="ltr">{account.phone}</span>}
                    <span>الطلبات: {account.order_count ?? 0}</span>
                    <span>إجمالي الشراء: {(account.total_spent ?? 0).toLocaleString('ar-EG')} جنيه</span>
                    {account.last_order_at && <span>آخر طلب: {new Date(account.last_order_at).toLocaleDateString('ar-EG')}</span>}
                    <span>الرصيد: غير متاح</span>
                  </div>
                </div>
                <div className="flex items-center justify-between gap-3 sm:justify-end">
                  <span className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-semibold ${account.role === 'admin' ? 'bg-amber-950/60 text-amber-200' : 'bg-neutral-800 text-neutral-300'}`}>
                    {account.role === 'admin' ? <ShieldCheck className="h-3.5 w-3.5" /> : <Shield className="h-3.5 w-3.5" />}
                    {account.role === 'admin' ? 'أدمن' : 'مستخدم عادي'}
                  </span>
                  {account.role === 'admin' && account.id !== currentUserId && (
                    <button type="button" onClick={() => void removeAdmin(account)} disabled={activeId === account.id}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-red-900/70 bg-red-950/30 px-3 py-2 text-xs font-semibold text-red-200 hover:bg-red-950/70 disabled:opacity-50">
                      <Trash2 className="h-3.5 w-3.5" /> {activeId === account.id ? 'جارٍ الإزالة...' : 'إزالة الأدمن'}
                    </button>
                  )}
                  {account.role === 'admin' && account.id === currentUserId && <span className="text-xs text-neutral-500">حسابك الحالي</span>}
                </div>
              </div>
            ))}
          </div>
        )}
      </section>
      <p className="text-xs leading-6 text-neutral-500">إزالة صلاحية الأدمن لا تحذف الحساب. لا يمكن إزالة صلاحية حسابك الحالي أو آخر أدمن بالموقع.</p>
    </div>
  );
};

export default AdminUsersPage;
