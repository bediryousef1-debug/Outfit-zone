import React, { useEffect, useState } from 'react';
import { supabase } from '../../lib/supabase';
import { useCustomerAuth } from '../../context/CustomerAuthContext';

type AccountOrder = {
  order_number: string;
  status: string;
  total: number;
  created_at: string;
  items: number;
};

const statusLabels: Record<string, string> = {
  pending: 'قيد المراجعة',
  confirmed: 'تم التأكيد',
  shipped: 'تم الشحن',
  delivered: 'تم التسليم',
  cancelled: 'ملغي',
  returned: 'مرتجع',
};

interface Props {
  onNavigate: (path: string) => void;
}

export const AccountPage: React.FC<Props> = ({ onNavigate }) => {
  const { loading, userId, email, profile, signOut, refreshProfile } = useCustomerAuth();
  const [orders, setOrders] = useState<AccountOrder[]>([]);
  const [ordersLoading, setOrdersLoading] = useState(false);
  const [ordersError, setOrdersError] = useState('');
  const [fullName, setFullName] = useState('');
  const [phone, setPhone] = useState('');
  const [saving, setSaving] = useState(false);
  const [saveMessage, setSaveMessage] = useState('');

  useEffect(() => {
    if (profile) {
      setFullName(profile.full_name);
      setPhone(profile.phone);
    }
  }, [profile]);

  useEffect(() => {
    if (loading) return;
    if (!userId) { onNavigate('/account/login'); return; }
    const load = async () => {
      if (!supabase) return;
      setOrdersLoading(true);
      setOrdersError('');
      try {
        const { data: { session } } = await supabase.auth.getSession();
        if (!session?.access_token) throw new Error('انتهت الجلسة. سجل الدخول من جديد.');
        const response = await fetch('/api/account/orders', {
          headers: { Authorization: `Bearer ${session.access_token}` },
        });
        const result = await response.json().catch(() => ({}));
        if (!response.ok) throw new Error(result.error || 'تعذر تحميل طلباتك.');
        setOrders(result.orders || []);
      } catch (err: any) {
        setOrdersError(err?.message || 'تعذر تحميل طلباتك.');
      } finally {
        setOrdersLoading(false);
      }
    };
    void load();
  }, [userId, loading, onNavigate]);

  const saveProfile = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!supabase || !userId) return;
    setSaving(true); setSaveMessage('');
    const { error } = await supabase.from('profiles').update({ full_name: fullName.trim(), phone: phone.trim() }).eq('id', userId);
    setSaving(false);
    if (error) { setSaveMessage('تعذر الحفظ: ' + error.message); return; }
    await refreshProfile();
    setSaveMessage('تم حفظ البيانات.');
  };

  if (loading) {
    return <div className="mx-auto max-w-3xl px-4 py-10 text-sm text-neutral-500">جارٍ تحميل حسابك...</div>;
  }

  return (
    <div className="mx-auto w-full max-w-3xl px-4 py-10" dir="rtl">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-neutral-900 dark:text-white">حسابي</h1>
          <p className="mt-1 text-sm text-neutral-500 dark:text-neutral-400" dir="ltr">{email}</p>
        </div>
        <button type="button" onClick={async () => { await signOut(); onNavigate('/'); }}
          className="rounded-lg border border-neutral-300 px-3 py-2 text-sm text-neutral-700 hover:bg-neutral-100 dark:border-neutral-700 dark:text-neutral-200 dark:hover:bg-neutral-900">
          تسجيل الخروج
        </button>
      </div>

      <section className="mt-6 rounded-xl border border-neutral-200 p-4 dark:border-neutral-800">
        <h2 className="text-sm font-bold text-neutral-900 dark:text-white">بياناتك</h2>
        <form onSubmit={saveProfile} className="mt-3 grid gap-3 sm:grid-cols-2">
          <input value={fullName} onChange={(e) => setFullName(e.target.value)} placeholder="الاسم بالكامل"
            className="rounded-lg border border-neutral-300 bg-white px-3 py-2.5 text-sm dark:border-neutral-700 dark:bg-neutral-950 dark:text-white" />
          <input value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="رقم الموبايل" dir="ltr"
            className="rounded-lg border border-neutral-300 bg-white px-3 py-2.5 text-sm dark:border-neutral-700 dark:bg-neutral-950 dark:text-white" />
          <div className="sm:col-span-2 flex items-center gap-3">
            <button type="submit" disabled={saving}
              className="rounded-lg bg-neutral-900 px-4 py-2 text-sm font-bold text-white disabled:opacity-50 dark:bg-white dark:text-black">
              {saving ? 'جارٍ الحفظ...' : 'حفظ البيانات'}
            </button>
            {saveMessage && <span className="text-xs text-neutral-500">{saveMessage}</span>}
          </div>
        </form>
        <p className="mt-3 text-xs text-neutral-500">
          رقم الموبايل بيساعدنا نربط الطلبات اللي عملتها كضيف قبل ما تعمل الحساب.
        </p>
      </section>

      <section className="mt-6 rounded-xl border border-neutral-200 p-4 dark:border-neutral-800">
        <h2 className="text-sm font-bold text-neutral-900 dark:text-white">طلباتك</h2>
        {ordersLoading && <p className="mt-3 text-sm text-neutral-500">جارٍ تحميل الطلبات...</p>}
        {ordersError && <p role="alert" className="mt-3 text-sm text-red-600 dark:text-red-300">{ordersError}</p>}
        {!ordersLoading && !ordersError && orders.length === 0 && (
          <p className="mt-3 text-sm text-neutral-500">مفيش طلبات مرتبطة بحسابك لحد الآن.</p>
        )}
        {orders.length > 0 && (
          <ul className="mt-3 divide-y divide-neutral-200 dark:divide-neutral-800">
            {orders.map((order) => (
              <li key={order.order_number} className="flex flex-wrap items-center justify-between gap-2 py-3">
                <div className="min-w-0">
                  <div dir="ltr" className="text-xs text-neutral-500">{order.order_number}</div>
                  <div className="text-sm text-neutral-900 dark:text-white">
                    {new Date(order.created_at).toLocaleDateString('ar-EG')} · {order.items} قطعة
                  </div>
                </div>
                <div className="flex items-center gap-3">
                  <span className="rounded-full bg-neutral-100 px-2.5 py-1 text-xs font-semibold text-neutral-700 dark:bg-neutral-900 dark:text-neutral-300">
                    {statusLabels[order.status] || order.status}
                  </span>
                  <span className="text-sm font-bold text-neutral-900 dark:text-white">{order.total.toLocaleString('ar-EG')} جنيه</span>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
};

export default AccountPage;
