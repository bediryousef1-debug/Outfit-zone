import React, { useEffect, useState } from 'react';
import { supabase } from '../../lib/supabase';
import { useCustomerAuth } from '../../context/CustomerAuthContext';
import { useLanguage } from '../../context/LanguageContext';
import { formatPrice, getOrderStatusLabel } from '../../utils/constants';

type AccountOrder = {
  order_number: string;
  status: string;
  total: number;
  created_at: string;
  items: number;
};

interface Props {
  onNavigate: (path: string) => void;
}

export const AccountPage: React.FC<Props> = ({ onNavigate }) => {
  const { loading, userId, email, profile, signOut, refreshProfile } = useCustomerAuth();
  const { language } = useLanguage();
  const isAr = language === 'ar';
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
        if (!session?.access_token) {
          throw new Error(isAr ? 'انتهت الجلسة. سجل الدخول من جديد.' : 'Session expired. Please sign in again.');
        }
        const response = await fetch('/api/account/orders', {
          headers: { Authorization: `Bearer ${session.access_token}` },
        });
        const result = await response.json().catch(() => ({}));
        if (!response.ok) {
          throw new Error(result.error || (isAr ? 'تعذر تحميل طلباتك.' : 'Could not load your orders.'));
        }
        setOrders(result.orders || []);
      } catch (err: any) {
        setOrdersError(err?.message || (isAr ? 'تعذر تحميل طلباتك.' : 'Could not load your orders.'));
      } finally {
        setOrdersLoading(false);
      }
    };
    void load();
  }, [userId, loading, onNavigate, isAr]);

  const saveProfile = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!supabase || !userId) return;
    setSaving(true); setSaveMessage('');
    const { error } = await supabase.from('profiles').update({ full_name: fullName.trim(), phone: phone.trim() }).eq('id', userId);
    setSaving(false);
    if (error) {
      setSaveMessage(isAr ? 'تعذر الحفظ: ' + error.message : 'Could not save: ' + error.message);
      return;
    }
    await refreshProfile();
    setSaveMessage(isAr ? 'تم حفظ البيانات.' : 'Details saved.');
  };

  if (loading) {
    return (
      <div className="mx-auto max-w-3xl px-4 py-10 text-sm text-neutral-500">
        {isAr ? 'جارٍ تحميل حسابك...' : 'Loading your account...'}
      </div>
    );
  }

  return (
    <div className="mx-auto w-full max-w-3xl px-4 py-10" dir="rtl">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-neutral-900 dark:text-white">{isAr ? 'حسابي' : 'My Account'}</h1>
          <p className="mt-1 text-sm text-neutral-500 dark:text-neutral-400" dir="ltr">{email}</p>
        </div>
        <button type="button" onClick={async () => { await signOut(); onNavigate('/'); }}
          className="rounded-lg border border-neutral-300 px-3 py-2 text-sm text-neutral-700 hover:bg-neutral-100 dark:border-neutral-700 dark:text-neutral-200 dark:hover:bg-neutral-900">
          {isAr ? 'تسجيل الخروج' : 'Sign Out'}
        </button>
      </div>

      <section className="mt-6 rounded-xl border border-neutral-200 p-4 dark:border-neutral-800">
        <h2 className="text-sm font-bold text-neutral-900 dark:text-white">{isAr ? 'بياناتك' : 'Your Details'}</h2>
        <form onSubmit={saveProfile} className="mt-3 grid gap-3 sm:grid-cols-2">
          <input value={fullName} onChange={(e) => setFullName(e.target.value)} placeholder={isAr ? 'الاسم بالكامل' : 'Full name'}
            className="rounded-lg border border-neutral-300 bg-white px-3 py-2.5 text-sm dark:border-neutral-700 dark:bg-neutral-950 dark:text-white" />
          <input value={phone} onChange={(e) => setPhone(e.target.value)} placeholder={isAr ? 'رقم الموبايل' : 'Mobile number'} dir="ltr"
            className="rounded-lg border border-neutral-300 bg-white px-3 py-2.5 text-sm dark:border-neutral-700 dark:bg-neutral-950 dark:text-white" />
          <div className="sm:col-span-2 flex items-center gap-3">
            <button type="submit" disabled={saving}
              className="rounded-lg bg-neutral-900 px-4 py-2 text-sm font-bold text-white disabled:opacity-50 dark:bg-white dark:text-black">
              {saving ? (isAr ? 'جارٍ الحفظ...' : 'Saving...') : (isAr ? 'حفظ البيانات' : 'Save Details')}
            </button>
            {saveMessage && <span className="text-xs text-neutral-500">{saveMessage}</span>}
          </div>
        </form>
        <p className="mt-3 text-xs text-neutral-500">
          {isAr
            ? 'رقم الموبايل بيساعدنا نربط الطلبات اللي عملتها كضيف قبل ما تعمل الحساب.'
            : 'Your mobile number helps us link any guest orders placed before you created this account.'}
        </p>
      </section>

      <section className="mt-6 rounded-xl border border-neutral-200 p-4 dark:border-neutral-800">
        <h2 className="text-sm font-bold text-neutral-900 dark:text-white">{isAr ? 'طلباتك' : 'Your Orders'}</h2>
        {ordersLoading && <p className="mt-3 text-sm text-neutral-500">{isAr ? 'جارٍ تحميل الطلبات...' : 'Loading orders...'}</p>}
        {ordersError && <p role="alert" className="mt-3 text-sm text-red-600 dark:text-red-300">{ordersError}</p>}
        {!ordersLoading && !ordersError && orders.length === 0 && (
          <p className="mt-3 text-sm text-neutral-500">
            {isAr ? 'مفيش طلبات مرتبطة بحسابك لحد الآن.' : 'No orders are linked to your account yet.'}
          </p>
        )}
        {orders.length > 0 && (
          <ul className="mt-3 divide-y divide-neutral-200 dark:divide-neutral-800">
            {orders.map((order) => (
              <li key={order.order_number} className="flex flex-wrap items-center justify-between gap-2 py-3">
                <div className="min-w-0">
                  <div dir="ltr" className="text-xs text-neutral-500">{order.order_number}</div>
                  <div className="text-sm text-neutral-900 dark:text-white">
                    {new Date(order.created_at).toLocaleDateString(isAr ? 'ar-EG' : 'en-US')} · {order.items}{' '}
                    {isAr ? 'قطعة' : order.items === 1 ? 'item' : 'items'}
                  </div>
                </div>
                <div className="flex items-center gap-3">
                  <span className="rounded-full bg-neutral-100 px-2.5 py-1 text-xs font-semibold text-neutral-700 dark:bg-neutral-900 dark:text-neutral-300">
                    {getOrderStatusLabel(order.status, language)}
                  </span>
                  <span className="text-sm font-bold text-neutral-900 dark:text-white">{formatPrice(order.total, language)}</span>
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
