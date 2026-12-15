import React, { useCallback, useEffect, useState } from 'react';
import { supabase } from '../../lib/supabase';

type Overview = {
  users: { total: number; newThisWeek: number };
  orders: { total: number; byStatus: Record<string, number> };
  revenueDelivered: number;
  topProducts: { name: string; units: number; revenue: number }[];
  latestOrders: { order_number: string; customer_name: string; status: string; total: number; created_at: string }[];
  pendingWithdrawals: number | null;
};

const statusLabels: Record<string, string> = {
  pending: 'قيد المراجعة',
  confirmed: 'تم التأكيد',
  shipped: 'تم الشحن',
  delivered: 'تم التسليم',
  cancelled: 'ملغي',
  returned: 'مرتجع',
};

export const AdminOverviewPanel: React.FC = () => {
  const [data, setData] = useState<Overview | null>(null);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    if (!supabase) { setError('اتصال قاعدة البيانات غير متاح.'); return; }
    const { data: { session } } = await supabase.auth.getSession();
    if (!session?.access_token) { setError('انتهت جلسة الدخول.'); return; }
    try {
      const response = await fetch('/api/admin/overview', {
        headers: { Authorization: `Bearer ${session.access_token}` },
      });
      const result = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(result.error || 'تعذر تحميل المؤشرات.');
      setData(result);
      setError('');
    } catch (err: any) {
      setError(err?.message || 'تعذر تحميل المؤشرات.');
    }
  }, []);

  useEffect(() => { void load(); }, [load]);

  if (error) {
    return <div role="alert" className="rounded-xl border border-red-900 bg-red-950/40 px-4 py-3 text-sm text-red-200">{error}</div>;
  }
  if (!data) {
    return <div className="rounded-xl border border-neutral-800 bg-neutral-900/60 p-5 text-sm text-neutral-400">جارٍ تحميل مؤشرات الحسابات والمنتجات...</div>;
  }

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <div className="rounded-xl border border-neutral-800 bg-neutral-900/70 p-4">
          <div className="text-xs text-neutral-400">إجمالي المستخدمين</div>
          <div className="mt-2 text-2xl font-bold text-white">{data.users.total.toLocaleString('ar-EG')}</div>
        </div>
        <div className="rounded-xl border border-neutral-800 bg-neutral-900/70 p-4">
          <div className="text-xs text-neutral-400">مستخدمون جدد هذا الأسبوع</div>
          <div className="mt-2 text-2xl font-bold text-white">{data.users.newThisWeek.toLocaleString('ar-EG')}</div>
        </div>
        <div className="rounded-xl border border-neutral-800 bg-neutral-900/70 p-4">
          <div className="text-xs text-neutral-400">إجمالي الطلبات</div>
          <div className="mt-2 text-2xl font-bold text-white">{data.orders.total.toLocaleString('ar-EG')}</div>
        </div>
        <div className="rounded-xl border border-neutral-800 bg-neutral-900/70 p-4">
          <div className="text-xs text-neutral-400">الإيراد المحصل</div>
          <div className="mt-2 text-2xl font-bold text-white">{data.revenueDelivered.toLocaleString('ar-EG')} جنيه</div>
        </div>
      </div>

      <div className="grid gap-3 lg:grid-cols-3">
        <section className="rounded-xl border border-neutral-800 bg-neutral-900/60 p-4">
          <h3 className="mb-3 text-sm font-bold text-white">الطلبات حسب الحالة</h3>
          <ul className="space-y-2 text-xs text-neutral-300">
            {Object.entries(data.orders.byStatus).length === 0 && <li className="text-neutral-500">لا توجد طلبات.</li>}
            {Object.entries(data.orders.byStatus).map(([status, count]) => (
              <li key={status} className="flex items-center justify-between">
                <span>{statusLabels[status] || status}</span>
                <span className="font-semibold text-white">{count}</span>
              </li>
            ))}
          </ul>
        </section>

        <section className="rounded-xl border border-neutral-800 bg-neutral-900/60 p-4">
          <h3 className="mb-3 text-sm font-bold text-white">أكثر المنتجات مبيعًا</h3>
          <ul className="space-y-2 text-xs text-neutral-300">
            {data.topProducts.length === 0 && <li className="text-neutral-500">لا توجد مبيعات بعد.</li>}
            {data.topProducts.map((product) => (
              <li key={product.name} className="flex items-start justify-between gap-2">
                <span className="min-w-0 truncate">{product.name}</span>
                <span className="shrink-0 font-semibold text-white">{product.units} قطعة</span>
              </li>
            ))}
          </ul>
          <p className="mt-3 text-[11px] text-neutral-500">السحوبات المعلقة: غير متاح — لا يوجد جدول محفظة أو سحوبات في قاعدة البيانات.</p>
        </section>

        <section className="rounded-xl border border-neutral-800 bg-neutral-900/60 p-4">
          <h3 className="mb-3 text-sm font-bold text-white">آخر النشاط</h3>
          <ul className="space-y-2 text-xs text-neutral-300">
            {data.latestOrders.length === 0 && <li className="text-neutral-500">لا يوجد نشاط بعد.</li>}
            {data.latestOrders.map((order) => (
              <li key={order.order_number} className="flex items-start justify-between gap-2">
                <span className="min-w-0">
                  <span className="block truncate">{order.customer_name || 'عميل'}</span>
                  <span dir="ltr" className="block text-[10px] text-neutral-500">{order.order_number}</span>
                </span>
                <span className="shrink-0 text-neutral-400">{new Date(order.created_at).toLocaleDateString('ar-EG')}</span>
              </li>
            ))}
          </ul>
        </section>
      </div>
    </div>
  );
};

export default AdminOverviewPanel;
