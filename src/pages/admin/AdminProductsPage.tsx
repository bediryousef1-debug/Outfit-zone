import React, { useEffect, useState, useMemo } from 'react';
import { Plus, Edit2, Archive, Trash2, Search, CheckCircle, XCircle, RefreshCw, AlertCircle, ExternalLink } from 'lucide-react';
import { AdminSupplierDetails, Product } from '../../types';
import { api } from '../../services/api';
import { formatPrice } from '../../utils/constants';
import { resolveImageUrl } from '../../utils/imageHelper';
import { supplierCostFloor } from '../../data/supplierFloors';

interface AdminProductsPageProps {
  onNewProduct: () => void;
  onEditProduct: (id: string) => void;
}

export const AdminProductsPage: React.FC<AdminProductsPageProps> = ({
  onNewProduct,
  onEditProduct,
}) => {
  const [products, setProducts] = useState<Product[]>([]);
  const [supplierDetailsByProduct, setSupplierDetailsByProduct] = useState<Record<string, AdminSupplierDetails>>({});
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'archived'>('all');
  const [archiveSuccess, setArchiveSuccess] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [pendingArchive, setPendingArchive] = useState<{ id: string; name: string } | null>(null);
  const [pendingDelete, setPendingDelete] = useState<{ id: string; name: string } | null>(null);
  const [activeSupplierLink, setActiveSupplierLink] = useState<{ name: string; url: string } | null>(null);
  // Supplier links are fetched on demand from the admin route, never from the product row.
  const [supplierLinks, setSupplierLinks] = useState<Record<string, string | null | undefined>>({});

  const loadProducts = async () => {
    setIsLoading(true);
    setLoadError(null);
    try {
      const data = await api.getProducts({ admin: true });
      setProducts(data);
      try {
        const rows = await api.adminGetSupplierDetails();
        setSupplierDetailsByProduct(Object.fromEntries(rows.map((row) => [row.product_id, row])));
      } catch (detailsError: any) {
        setSupplierDetailsByProduct({});
        setActionError(detailsError?.message || 'تعذر تحميل بيانات المورد.');
      }
    } catch (err: any) {
      console.error('Failed to load admin products:', err);
      setLoadError(err?.message || 'تعذر تحميل المنتجات. حاول تحديث القائمة.');
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    loadProducts();
  }, []);

  const handleArchive = async (id: string, name: string) => {
    setActionError(null);
    try {
      await api.adminArchiveProduct(id);
      setArchiveSuccess(`تم أرشفة الموديل "${name}" بنجاح.`);
      loadProducts();
      setTimeout(() => setArchiveSuccess(null), 3000);
    } catch (err: any) {
      setActionError(err?.message || 'فشل أرشفة المنتج');
    }
  };

  const handleDelete = async (id: string, name: string) => {
    setActionError(null);
    try {
      await api.adminDeleteProduct(id);
      setPendingDelete(null);
      setArchiveSuccess(`تم حذف الموديل "${name}" بنجاح.`);
      loadProducts();
      setTimeout(() => setArchiveSuccess(null), 3000);
    } catch (err: any) {
      setActionError(err?.message || 'فشل حذف المنتج');
    }
  };

  const filteredProducts = useMemo(() => {
    return products.filter((p) => {
      if (statusFilter === 'active' && !p.is_active) return false;
      if (statusFilter === 'archived' && p.is_active) return false;

      if (search) {
        const term = search.toLowerCase();

          const supplierDetails = supplierDetailsByProduct[p.id];
          return (
          p.name.toLowerCase().includes(term) ||
          p.name_en?.toLowerCase().includes(term) ||
          p.slug.toLowerCase().includes(term) ||
          p.category?.name?.toLowerCase().includes(term) ||
          p.category?.name_en?.toLowerCase().includes(term) ||
          supplierDetails?.supplier_code?.toLowerCase().includes(term) ||
          supplierDetails?.supplier_reference?.toLowerCase().includes(term)
          );
      }

      return true;
    });
  }, [products, supplierDetailsByProduct, search, statusFilter]);

  return (
    <div className="space-y-6">
      {/* Title & Action */}
      <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-4 rounded-2xl border border-neutral-800 bg-[#121216] p-4 sm:p-5">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold text-white">
            إدارة منتجات وموديلات Outfit Zone
          </h1>
          <p className="text-xs text-neutral-400 mt-1">
            إضافة موديلات جديدة أسبوعيًا، تحديث المقاسات، والتحكم في المخزون.
          </p>
        </div>

        <div className="flex w-full sm:w-auto items-center gap-2">
        <button
          type="button"
          onClick={loadProducts}
          disabled={isLoading}
          className="p-2.5 rounded-xl border border-neutral-700 bg-neutral-900 text-neutral-300 hover:text-white hover:bg-neutral-800 disabled:opacity-50 transition-colors cursor-pointer"
          title="تحديث قائمة المنتجات"
          aria-label="تحديث قائمة المنتجات"
        >
          <RefreshCw className={`w-4 h-4 ${isLoading ? 'animate-spin' : ''}`} />
        </button>
        <button
          type="button"
          onClick={onNewProduct}
          className="flex-1 sm:flex-none justify-center py-2.5 px-4 bg-white text-black font-extrabold text-xs rounded-xl hover:bg-neutral-200 transition-colors flex items-center gap-2 shadow-sm cursor-pointer"
        >
          <Plus className="w-4 h-4" />
          <span>إضافة موديل جديد</span>
        </button>
        </div>
      </div>

      {loadError && (
        <div role="alert" className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-4 rounded-xl bg-red-950/40 border border-red-800/70 text-red-200 text-xs">
          <div className="flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{loadError}</span>
          </div>
          <button type="button" onClick={loadProducts} className="px-3 py-2 rounded-lg border border-red-800 bg-red-950/60 hover:bg-red-900/60 font-bold">إعادة المحاولة</button>
        </div>
      )}

      {actionError && (
        <div role="alert" className="flex items-center justify-between gap-3 p-3.5 rounded-xl bg-red-950/40 border border-red-800/70 text-red-200 text-xs">
          <div className="flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{actionError}</span>
          </div>
          <button type="button" onClick={() => setActionError(null)} aria-label="إغلاق الرسالة" className="text-red-300 hover:text-white px-2 py-0.5 cursor-pointer">✕</button>
        </div>
      )}

      {activeSupplierLink && (
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-3.5 rounded-xl bg-emerald-950/40 border border-emerald-800/60 text-emerald-200 text-xs">
          <div className="flex items-center gap-2 min-w-0">
            <ExternalLink className="w-4 h-4 shrink-0 text-emerald-400" />
            <span className="truncate">رابط المورد لموديل «{activeSupplierLink.name}»:</span>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <a
              href={activeSupplierLink.url}
              target="_blank"
              rel="noopener noreferrer"
              className="px-3 py-1.5 rounded-lg bg-emerald-700 hover:bg-emerald-600 text-white font-bold inline-flex items-center gap-1.5"
            >
              <span>فتح رابط المورد ↗</span>
            </a>
            <button
              type="button"
              onClick={() => setActiveSupplierLink(null)}
              aria-label="إغلاق رابط المورد"
              className="px-2 py-1 text-emerald-300 hover:text-white cursor-pointer"
            >
              ✕
            </button>
          </div>
        </div>
      )}

      {pendingArchive && (
        <div role="alertdialog" aria-label="تأكيد إخفاء الموديل" className="sticky top-20 z-20 rounded-xl border border-amber-800 bg-neutral-950 p-4 text-neutral-100" aria-modal="false">
          <p className="text-sm">إخفاء {pendingArchive.name} من المتجر؟ الطلبات السابقة مش هتتغير.</p>
          <div className="mt-3 flex flex-wrap gap-3 text-sm">
            <button type="button" className="min-h-[36px] rounded px-4 py-2 bg-amber-700 hover:bg-amber-600 text-white font-semibold cursor-pointer" onClick={() => {
              const { id, name } = pendingArchive;
              setPendingArchive(null);
              void handleArchive(id, name);
            }}>تأكيد الإخفاء</button>
            <button type="button" className="min-h-[36px] rounded px-4 py-2 bg-neutral-800 hover:bg-neutral-700 text-neutral-100 cursor-pointer" onClick={() => setPendingArchive(null)}>إلغاء الإخفاء</button>
          </div>
        </div>
      )}

      {pendingDelete && (
        <div role="alertdialog" aria-label="تأكيد حذف الموديل" className="sticky top-20 z-20 rounded-xl border border-red-800 bg-neutral-950 p-4 text-neutral-100" aria-modal="false">
          <p className="text-sm">هل أنت متأكد من حذف الموديل «{pendingDelete.name}» نهائيًا من قاعدة البيانات؟ لن يتم حذف بيانات الطلبات السابقة المرتبطة به.</p>
          <div className="mt-3 flex flex-wrap gap-3 text-sm">
            <button type="button" className="min-h-[36px] rounded px-4 py-2 bg-red-600 hover:bg-red-700 text-white font-bold cursor-pointer" onClick={() => {
              const { id, name } = pendingDelete;
              void handleDelete(id, name);
            }}>تأكيد الحذف</button>
            <button type="button" className="min-h-[36px] rounded px-4 py-2 bg-neutral-800 hover:bg-neutral-700 text-neutral-100 cursor-pointer" onClick={() => setPendingDelete(null)}>إلغاء</button>
          </div>
        </div>
      )}

      {archiveSuccess && (
        <div className="p-3 rounded-xl bg-emerald-950/60 border border-emerald-800 text-emerald-300 text-xs flex items-center justify-between gap-2">
          <span>{archiveSuccess}</span>
          <button type="button" onClick={() => setArchiveSuccess(null)} aria-label="إغلاق الرسالة" className="text-emerald-300 hover:text-white px-1 cursor-pointer">✕</button>
        </div>
      )}

      {/* Controls: Search and Status tabs */}
      <div className="flex flex-col lg:flex-row items-stretch lg:items-center justify-between gap-3 rounded-xl border border-neutral-800 bg-[#0e0e12] p-3 sm:p-4">
        <div className="relative max-w-sm flex-1">
          <input
            type="text"
            placeholder="بحث بالاسم، الرابط، أو القسم..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="w-full bg-[#121216] border border-neutral-800 rounded-lg py-2 pr-9 pl-4 text-xs text-white placeholder-neutral-500 focus:outline-none focus:border-neutral-600"
          />
          <Search className="w-4 h-4 text-neutral-500 absolute top-1/2 -translate-y-1/2 right-3 pointer-events-none" />
        </div>

        <div className="flex items-center flex-wrap bg-[#121216] border border-neutral-800 rounded-lg p-1 text-xs self-start sm:self-auto gap-1">
          {[
            { id: 'all', label: 'الكل' },
            { id: 'active', label: 'النشطة بالمتجر' },
            { id: 'archived', label: 'المؤرشفة' },
          ].map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setStatusFilter(tab.id as any)}
              className={`min-h-[32px] py-1 px-3 rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                statusFilter === tab.id
                  ? 'bg-neutral-800 text-white font-bold'
                  : 'text-neutral-400 hover:text-white'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      {/* Product Table */}
      <div className="bg-[#121216] border border-neutral-800 rounded-2xl overflow-hidden shadow-xl">
        {isLoading ? (
          <div className="p-8 space-y-3">
            {[1, 2, 3, 4].map((i) => (
              <div key={i} className="h-16 bg-neutral-900 rounded-lg animate-pulse" />
            ))}
          </div>
        ) : loadError ? (
          <div className="p-10 text-center text-xs text-neutral-400">تعذر تحميل القائمة. استخدم زر إعادة المحاولة بالأعلى.</div>
        ) : filteredProducts.length === 0 ? (
          <div className="p-12 text-center text-xs text-neutral-500">
            لا توجد منتجات مطابقة للبحث أو الفلتر.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-right text-xs">
              <thead>
                <tr className="border-b border-neutral-800 text-neutral-400 bg-neutral-950/40 whitespace-nowrap">
                  <th className="py-3 px-4">الصورة</th>
                  <th className="py-3 px-4">اسم الموديل</th>
                  <th className="py-3 px-4">القسم</th>
                  <th className="py-3 px-4">السعر</th>
                  <th className="py-3 px-4">سعر المورد</th>
                  <th className="py-3 px-4">الترتيب</th>
                  <th className="py-3 px-4">إجمالي المخزون</th>
                  <th className="py-3 px-4">الحالة</th>
                  <th className="py-3 px-4 text-center max-sm:sticky max-sm:left-0 max-sm:z-10 max-sm:bg-[#121216] max-sm:border-r max-sm:border-neutral-800">إجراءات</th>
                </tr>
              </thead>

              <tbody className="divide-y divide-neutral-900">
                {filteredProducts.map((product) => {
                  const totalStock =
                    product.variants?.reduce(
                      (sum, v) => sum + v.stock_quantity,
                      0
                    ) || 0;

                  const rawImg = product.images?.[0]?.image_url;
                  const primaryImg = resolveImageUrl(rawImg);
                  const supplierDetails = supplierDetailsByProduct[product.id];
                  const supplierPrice = supplierDetails?.supplier_price ?? supplierCostFloor(product.slug);
                  const priceAtOrBelowSupplier = supplierPrice !== null && Number(product.price) <= supplierPrice;

                  return (
                    <tr
                      key={product.id}
                      className="hover:bg-neutral-900/40 transition-colors"
                    >
                      <td className="py-3 px-4">
                        <img
                          src={primaryImg}
                          alt={product.name}
                          referrerPolicy="no-referrer"
                          onError={(e) => {
                            const target = e.currentTarget;
                            target.onerror = null;
                            target.src = '/placeholder-product.svg';
                          }}
                          className="w-10 h-12 object-cover rounded bg-neutral-950 border border-neutral-800 shrink-0"
                        />
                      </td>

                      <td className="py-3 px-4">
                        <div className="font-bold text-white text-xs">
                          {product.name}
                        </div>

                        {product.name_en && (
                          <div className="text-[11px] text-neutral-400 mt-0.5">
                            {product.name_en}
                          </div>
                        )}

                        <div className="text-[11px] font-mono text-neutral-500 mt-0.5">
                          {product.slug}
                        </div>
                      </td>

                      <td className="py-3 px-4 text-neutral-300">
                        <div>
                          {product.category?.name || 'ستريت وير'}
                        </div>

                        {product.category?.name_en && (
                          <div className="text-[11px] text-neutral-500 mt-0.5">
                            {product.category.name_en}
                          </div>
                        )}
                      </td>

                      <td className="py-3 px-4 font-mono-numbers font-bold whitespace-nowrap">
                        <span
                          className={priceAtOrBelowSupplier ? 'text-red-400' : 'text-white'}
                          title={priceAtOrBelowSupplier ? 'السعر عند سعر المورد أو أقل منه' : undefined}
                        >
                          {formatPrice(product.price)}
                        </span>
                      </td>

                      <td className="py-3 px-4 font-mono-numbers whitespace-nowrap">
                        {supplierPrice === null ? (
                          <span className="text-xs text-neutral-500" title="لا يوجد سعر مورد مسجّل لهذا الموديل">
                            —
                          </span>
                        ) : (
                          <div className={priceAtOrBelowSupplier ? 'text-red-400 font-bold' : 'text-neutral-300'}>
                            <div title={priceAtOrBelowSupplier ? 'السعر عند سعر المورد أو أقل — لا تبيع تحته' : 'سعر المورد'}>
                              {formatPrice(supplierPrice)}
                            </div>
                            {priceAtOrBelowSupplier && <div className="text-[10px] text-red-400">لا تبيع تحته</div>}
                          </div>
                        )}
                        {(supplierDetails?.supplier_code || supplierDetails?.supplier_reference) && (
                          <div className="mt-1 text-[10px] leading-relaxed text-neutral-500">
                            {supplierDetails.supplier_code && <div>كود: {supplierDetails.supplier_code}</div>}
                            {supplierDetails.supplier_reference && <div>{supplierDetails.supplier_reference}</div>}
                          </div>
                        )}
                      </td>

                      <td className="py-3 px-4 whitespace-nowrap">
                        <input
                          key={`${product.id}-${product.sort_order ?? 'none'}`}
                          type="number"
                          min="1"
                          step="1"
                          defaultValue={product.sort_order ?? ''}
                          placeholder="—"
                          aria-label={`ترتيب ${product.name}`}
                          title="ترتيب الظهور في المتجر — الرقم الأصغر يظهر الأول"
                          onKeyDown={(event) => {
                            if (event.key === 'Enter') {
                              (event.target as HTMLInputElement).blur();
                            }
                          }}
                          onBlur={async (event) => {
                            const raw = event.target.value.trim();
                            const current = product.sort_order ?? null;
                            if (raw !== '') {
                              const parsed = Number(raw);
                              if (!Number.isFinite(parsed) || parsed < 1) {
                                setActionError('يرجى إدخال رقم ترتيب صحيح يبدأ من 1 أو ترك الخانة فارغة.');
                                event.target.value = current === null ? '' : String(current);
                                return;
                              }
                            }
                            const next = raw === '' ? null : Math.floor(Number(raw));
                            if (next === current) return;
                            setActionError(null);
                            try {
                              await api.adminUpdateProductOrder(product.id, next);
                              setProducts((prev) =>
                                prev.map((item) =>
                                  item.id === product.id
                                    ? { ...item, sort_order: next }
                                    : item
                                )
                              );
                            } catch (err: any) {
                              setActionError(err?.message || 'فشل حفظ الترتيب');
                              event.target.value =
                                current === null ? '' : String(current);
                            }
                          }}
                          className="w-16 bg-neutral-900 border border-neutral-800 rounded-lg py-1 px-2 text-xs text-white focus:outline-none focus:border-white font-mono"
                        />
                      </td>

                      <td className="py-3 px-4 whitespace-nowrap">
                        <span
                          className={`font-mono-numbers font-bold ${
                            totalStock <= 0
                              ? 'text-red-400'
                              : totalStock < 5
                              ? 'text-amber-400'
                              : 'text-neutral-200'
                          }`}
                        >
                          {totalStock} قطعة
                        </span>
                      </td>

                      <td className="py-3 px-4 whitespace-nowrap">
                        {product.is_active ? (
                          <span className="inline-flex items-center gap-1 text-[11px] text-emerald-400 bg-emerald-950/40 border border-emerald-800/40 px-2 py-0.5 rounded-full">
                            <CheckCircle className="w-3 h-3" />
                            <span>معروض</span>
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 text-[11px] text-neutral-400 bg-neutral-900 border border-neutral-800 px-2 py-0.5 rounded-full">
                            <XCircle className="w-3 h-3" />
                            <span>مؤرشف</span>
                          </span>
                        )}
                      </td>

                      <td className="py-3 px-4 whitespace-nowrap max-sm:sticky max-sm:left-0 max-sm:z-10 max-sm:bg-[#121216] max-sm:border-r max-sm:border-neutral-800">
                        <div className="flex items-center justify-center gap-2">
                          {supplierLinks[product.id] !== null ? (
                            <button
                              type="button"
                              onClick={async () => {
                                setActionError(null);
                                try {
                                  let url = supplierLinks[product.id];
                                  if (!url) {
                                    const source = await api.adminGetSupplierSource(product.id);
                                    url = source?.url || '';
                                    setSupplierLinks((prev) => ({ ...prev, [product.id]: url || null }));
                                  }
                                  if (url) {
                                    setActiveSupplierLink({ name: product.name, url });
                                  } else {
                                    setActionError(`مفيش رابط مورد محفوظ للموديل "${product.name}".`);
                                  }
                                } catch (err: any) {
                                  setActionError(err?.message || 'تعذر جلب رابط المورد.');
                                }
                              }}
                              className="min-w-[32px] min-h-[32px] inline-flex items-center justify-center p-2 rounded-lg bg-emerald-950 hover:bg-emerald-900 text-emerald-300 hover:text-emerald-200 transition-colors cursor-pointer"
                              title="فتح عند المورد ↗"
                              aria-label={`عرض رابط المورد لموديل ${product.name}`}
                            >
                              <ExternalLink className="w-3.5 h-3.5" />
                            </button>
                          ) : (
                            <span
                              className="min-w-[32px] min-h-[32px] inline-flex items-center justify-center p-2 rounded-lg bg-neutral-900 text-neutral-500 cursor-not-allowed"
                              title="مفيش رابط مورد محفوظ"
                              aria-label="لا يوجد رابط مورد محفوظ"
                            >
                              <ExternalLink className="w-3.5 h-3.5" />
                            </span>
                          )}

                          <button
                            type="button"
                            onClick={() => onEditProduct(product.id)}
                            className="min-w-[32px] min-h-[32px] inline-flex items-center justify-center p-2 rounded-lg bg-neutral-900 hover:bg-neutral-800 text-neutral-300 hover:text-white transition-colors cursor-pointer"
                            title="تعديل الموديل والمخزون"
                            aria-label={`تعديل ${product.name}`}
                          >
                            <Edit2 className="w-3.5 h-3.5" />
                          </button>

                          {product.is_active ? (
                            <button
                              type="button"
                              onClick={() =>
                                setPendingArchive({ id: product.id, name: product.name })
                              }
                              className="min-w-[32px] min-h-[32px] inline-flex items-center justify-center p-2 rounded-lg bg-neutral-900 hover:bg-amber-950/40 text-neutral-400 hover:text-amber-400 transition-colors cursor-pointer"
                              title="أرشفة المنتج (إخفاء من المتجر)"
                              aria-label={`أرشفة ${product.name}`}
                            >
                              <Archive className="w-3.5 h-3.5" />
                            </button>
                          ) : (
                            <button
                              type="button"
                              onClick={async () => {
                                setActionError(null);
                                try {
                                  const { images, variants, ...fields } = product;
                                  await api.adminUpdateProduct(product.id, {
                                    ...fields,
                                    is_active: true,
                                  });
                                  loadProducts();
                                } catch (e: any) {
                                  setActionError(e?.message || 'فشل إعادة التفعيل');
                                }
                              }}
                              className="min-w-[32px] min-h-[32px] inline-flex items-center justify-center p-2 rounded-lg bg-neutral-900 hover:bg-emerald-950/40 text-neutral-400 hover:text-emerald-400 transition-colors cursor-pointer"
                              title="إعادة تفعيل وعرض بالمتجر"
                              aria-label={`إعادة تفعيل ${product.name}`}
                            >
                              <CheckCircle className="w-3.5 h-3.5" />
                            </button>
                          )}

                          <button
                            type="button"
                            onClick={() =>
                              setPendingDelete({ id: product.id, name: product.name })
                            }
                            className="min-w-[32px] min-h-[32px] inline-flex items-center justify-center p-2 rounded-lg bg-neutral-900 hover:bg-red-950/60 text-neutral-400 hover:text-red-400 transition-colors cursor-pointer"
                            title="حذف المنتج نهائيًا"
                            aria-label={`حذف ${product.name}`}
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
};