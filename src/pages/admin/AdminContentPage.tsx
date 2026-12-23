import React, { useEffect, useState } from 'react';
import { StoreContent } from '../../types';
import { api } from '../../services/api';
import { useStore } from '../../context/StoreContext';
import {
  FileText,
  Save,
  Check,
  AlertCircle,
  RefreshCw,
  ToggleRight,
  Sparkles,
  Upload,
  Image as ImageIcon,
  X,
} from 'lucide-react';

export const AdminContentPage: React.FC = () => {
  const { refreshData } = useStore();
  const [content, setContent] = useState<StoreContent | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [isUploadingImage, setIsUploadingImage] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  const fetchContent = async () => {
    setIsLoading(true);
    setError(null);

    try {
      const data = await api.getStoreContent();

      setContent({
        ...data,
        editorial_subtitle_ar:
          data.editorial_subtitle_ar ||
          '...أكثر من مجرد ملابس',
        editorial_subtitle_en:
          data.editorial_subtitle_en ||
          '...More Than Just Clothes',
        editorial_title_ar:
          data.editorial_title_ar ||
          'إنه حضور',
        editorial_title_en:
          data.editorial_title_en ||
          'It is a Presence',
        editorial_description_ar:
          data.editorial_description_ar ||
          'تصاميم تعكس ذوقك العصري، بتفاصيل راقية وخامات قطنية فاخرة تناسب كل لحظة في يومك.',
        editorial_description_en:
          data.editorial_description_en ||
          'Designs that reflect your modern taste, with refined details and premium cotton fabrics made for every moment of your day.',
        editorial_button_text_ar:
          data.editorial_button_text_ar ||
          'اكتشف المزيد',
        editorial_button_text_en:
          data.editorial_button_text_en ||
          'Discover More',
        editorial_image_url:
          data.editorial_image_url ||
          '/images/hero_streetwear_editorial_1790342899745.jpg',
      });
    } catch (err: any) {
      setError(err.message || 'فشل جلب محتوى المتجر');
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    fetchContent();
  }, []);

  const handleChange = (field: keyof StoreContent, value: any) => {
    if (!content) return;

    setContent({
      ...content,
      [field]: value,
    });
  };

  const handleUploadEditorialImage = async (
    e: React.ChangeEvent<HTMLInputElement>
  ) => {
    const file = e.target.files?.[0];

    if (!file) return;

    setIsUploadingImage(true);
    setError(null);
    setSuccessMsg(null);

    try {
      const imageUrl = await api.uploadStoreImage(file);

      handleChange('editorial_image_url', imageUrl);

      setSuccessMsg(
        'تم رفع صورة الـ Editorial بنجاح. اضغط حفظ التعديلات لتثبيت الرابط في Supabase.'
      );

      setTimeout(() => setSuccessMsg(null), 5000);
    } catch (err: any) {
      setError(err.message || 'فشل رفع صورة الـ Editorial');
    } finally {
      setIsUploadingImage(false);

      e.target.value = '';
    }
  };

  const handleOptimizeCurrentEditorialImage = async () => {
    if (!content?.editorial_image_url) return;

    setIsUploadingImage(true);
    setError(null);
    setSuccessMsg(null);

    try {
      const response = await fetch(content.editorial_image_url);
      if (!response.ok) {
        throw new Error('تعذر تحميل الصورة الحالية. جرّب رفع الملف من جهازك بدلًا من ذلك.');
      }

      const blob = await response.blob();
      if (!blob.type.startsWith('image/')) {
        throw new Error('الرابط الحالي لا يعيد ملف صورة صالحًا.');
      }

      const extension = (blob.type.split('/')[1] || 'jpeg').replace('jpeg', 'jpg');
      const file = new File([blob], `editorial-current.${extension}`, {
        type: blob.type,
      });
      const imageUrl = await api.uploadStoreImage(file);

      handleChange('editorial_image_url', imageUrl);
      setSuccessMsg('تم رفع نسخة WebP مضغوطة من الصورة الحالية. اضغط «حفظ التعديلات» لتحديث الموقع.');
    } catch (err: any) {
      setError(err?.message || 'تعذر تحسين الصورة الحالية. يمكنك اختيار الملف الأصلي من جهازك ورفعه.');
    } finally {
      setIsUploadingImage(false);
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();

    if (!content) return;

    setIsSaving(true);
    setError(null);
    setSuccessMsg(null);

    try {
      await api.adminUpdateStoreContent(content);
      await refreshData();

      setSuccessMsg('تم حفظ وتحديث محتوى المتجر في Supabase بنجاح!');

      setTimeout(() => setSuccessMsg(null), 4000);
    } catch (err: any) {
      setError(err.message || 'فشل حفظ محتوى المتجر');
    } finally {
      setIsSaving(false);
    }
  };

  if (isLoading) {
    return (
      <div className="p-16 text-center text-neutral-400 text-xs flex items-center justify-center gap-2">
        <RefreshCw className="w-4 h-4 animate-spin" />
        <span>جاري تحميل محتوى المتجر...</span>
      </div>
    );
  }

  if (!content) {
    return (
      <div className="p-8 text-center text-red-400 text-xs">
        لم يتم العثور على محتوى المتجر.
      </div>
    );
  }

  return (
    <form
      onSubmit={handleSave}
      className="space-y-8 max-w-5xl mx-auto pb-12"
    >
      {/* Header & Save Button */}
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 sticky top-16 z-20 bg-[#09090b]/95 backdrop-blur-md py-4 border-b border-neutral-800 max-sm:static max-sm:bg-transparent max-sm:backdrop-blur-none max-sm:border-b-0 max-sm:pb-0">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold text-white flex items-center gap-2">
            <FileText className="w-6 h-6 text-neutral-300" />
            <span>نظام إدارة محتوى المتجر (CMS)</span>
          </h1>

          <p className="text-xs text-neutral-400 mt-1">
            التحكم الكامل في نصوص الواجهة، الأقسام، الشعار، والسياسات مع الحفظ الفوري في Supabase.
          </p>
        </div>

        <button
          type="submit"
          disabled={isSaving}
          className="w-full sm:w-auto justify-center py-2.5 px-6 min-h-[38px] rounded-xl bg-white hover:bg-neutral-200 text-black font-black text-xs transition-all shadow-lg flex items-center gap-2 cursor-pointer disabled:opacity-50 max-sm:hidden"
        >
          <Save className="w-4 h-4" />
          <span>{isSaving ? 'جاري الحفظ...' : 'حفظ التعديلات'}</span>
        </button>
      </div>

      {/* Phones: only the save row sticks, so the title and description scroll
          away instead of eating the top third of a 360px screen. */}
      <div className="sm:hidden sticky top-16 z-20 -mx-4 px-4 py-2 bg-[#09090b]/95 backdrop-blur-md border-b border-neutral-800">
        <button
          type="submit"
          disabled={isSaving}
          className="w-full justify-center py-2.5 px-6 min-h-[38px] rounded-xl bg-white hover:bg-neutral-200 text-black font-black text-xs transition-all shadow-lg flex items-center gap-2 cursor-pointer disabled:opacity-50"
        >
          <Save className="w-4 h-4" />
          <span>{isSaving ? 'جاري الحفظ...' : 'حفظ التعديلات'}</span>
        </button>
      </div>

      {/* Notifications */}
      {successMsg && (
        <div className="p-4 rounded-xl bg-emerald-950/80 border border-emerald-800 flex items-center justify-between gap-2.5 text-xs text-emerald-200 animate-in fade-in">
          <div className="flex items-center gap-2.5 min-w-0">
            <Check className="w-4 h-4 text-emerald-400 shrink-0" />
            <span>{successMsg}</span>
          </div>
          <button
            type="button"
            onClick={() => setSuccessMsg(null)}
            aria-label="إغلاق التنبيه"
            className="text-emerald-300 hover:text-white p-1 rounded cursor-pointer shrink-0"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {error && (
        <div className="p-4 rounded-xl bg-red-950/80 border border-red-800 flex items-center justify-between gap-2.5 text-xs text-red-200 animate-in fade-in">
          <div className="flex items-center gap-2.5 min-w-0">
            <AlertCircle className="w-4 h-4 text-red-400 shrink-0" />
            <span>{error}</span>
          </div>
          <button
            type="button"
            onClick={() => setError(null)}
            aria-label="إغلاق التنبيه"
            className="text-red-300 hover:text-white p-1 rounded cursor-pointer shrink-0"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* 1. Homepage Section Visibility Toggles */}
      <div className="p-6 rounded-2xl bg-[#0f0f13] border border-neutral-800 space-y-4 shadow-md">
        <div className="flex items-center gap-2 text-white font-bold text-sm border-b border-neutral-800/80 pb-3">
          <ToggleRight className="w-4 h-4 text-neutral-300" />
          <span>
            التحكم في إظهار وإخفاء أقسام الصفحة الرئيسية (Section Toggles)
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 pt-2">
          {[
            {
              key: 'show_hero',
              label: 'قسم الواجهة الرئيسي (Hero Banner)',
            },
            {
              key: 'show_featured',
              label: 'قسم الموديلات المميزة (Featured)',
            },
            {
              key: 'show_new_arrivals',
              label: 'قسم وصل حديثًا (New Arrivals)',
            },
            {
              key: 'show_categories',
              label: 'قسم استعراض الأقسام (Categories)',
            },
            {
              key: 'show_trust',
              label: 'قسم قصة البراند والخامات (Trust/Story)',
            },
            {
              key: 'show_contact_cta',
              label: 'بانر التواصل والدعم السريع (Contact CTA)',
            },
          ].map((item) => {
            const isEnabled = (content as any)[item.key];

            return (
              <label
                key={item.key}
                className="flex items-center justify-between p-3.5 rounded-xl bg-neutral-900 border border-neutral-800 hover:border-neutral-700 transition-colors cursor-pointer select-none"
              >
                <span className="text-xs font-semibold text-neutral-200">
                  {item.label}
                </span>

                <input
                  type="checkbox"
                  checked={isEnabled}
                  onChange={(e) =>
                    handleChange(item.key as any, e.target.checked)
                  }
                  className="w-4 h-4 rounded bg-neutral-800 border-neutral-700 text-white accent-white cursor-pointer"
                />
              </label>
            );
          })}
        </div>
      </div>

      {/* 2. Hero Section & Announcement Bar */}
      <div className="p-6 rounded-2xl bg-[#0f0f13] border border-neutral-800 space-y-5 shadow-md">
        <div className="flex items-center gap-2 text-white font-bold text-sm border-b border-neutral-800/80 pb-3">
          <Sparkles className="w-4 h-4 text-neutral-300" />
          <span>
            الواجهة الرئيسية وشريط الإعلانات (Hero & Announcement)
          </span>
        </div>

        <div>
          <label className="block text-xs font-semibold text-neutral-300 mb-1.5">
            نص شريط الإعلان العلوي (Announcement Bar)
          </label>

          <input
            type="text"
            value={content.announcement_text}
            onChange={(e) =>
              handleChange('announcement_text', e.target.value)
            }
            className="w-full px-3.5 py-2.5 rounded-xl bg-neutral-900 border border-neutral-800 text-white text-xs focus:outline-none focus:border-white transition-colors"
          />
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-semibold text-neutral-300 mb-1.5">
              عنوان البانر الرئيسي بالعربية (Hero Title AR)
            </label>

            <input
              type="text"
              value={content.hero_title}
              onChange={(e) =>
                handleChange('hero_title', e.target.value)
              }
              className="w-full px-3.5 py-2.5 rounded-xl bg-neutral-900 border border-neutral-800 text-white text-xs focus:outline-none focus:border-white transition-colors"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-neutral-300 mb-1.5">
              عنوان البانر الرئيسي بالإنجليزية (Hero Title EN)
            </label>

            <input
              type="text"
              value={content.hero_title_en || ''}
              onChange={(e) =>
                handleChange('hero_title_en', e.target.value)
              }
              dir="ltr"
              className="w-full px-3.5 py-2.5 rounded-xl bg-neutral-900 border border-neutral-800 text-white text-xs focus:outline-none focus:border-white transition-colors"
            />
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-semibold text-neutral-300 mb-1.5">
              العنوان الفرعي بالعربية (Hero Subtitle AR)
            </label>

            <input
              type="text"
              value={content.hero_subtitle}
              onChange={(e) =>
                handleChange('hero_subtitle', e.target.value)
              }
              className="w-full px-3.5 py-2.5 rounded-xl bg-neutral-900 border border-neutral-800 text-white text-xs focus:outline-none focus:border-white transition-colors"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-neutral-300 mb-1.5">
              العنوان الفرعي بالإنجليزية (Hero Subtitle EN)
            </label>

            <input
              type="text"
              value={content.hero_subtitle_en || ''}
              onChange={(e) =>
                handleChange('hero_subtitle_en', e.target.value)
              }
              dir="ltr"
              className="w-full px-3.5 py-2.5 rounded-xl bg-neutral-900 border border-neutral-800 text-white text-xs focus:outline-none focus:border-white transition-colors"
            />
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-semibold text-neutral-300 mb-1.5">
              نص زر الشراء بالعربية (Hero Button AR)
            </label>

            <input
              type="text"
              value={content.hero_button_text}
              onChange={(e) =>
                handleChange('hero_button_text', e.target.value)
              }
              className="w-full px-3.5 py-2.5 rounded-xl bg-neutral-900 border border-neutral-800 text-white text-xs focus:outline-none focus:border-white transition-colors"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-neutral-300 mb-1.5">
              نص زر الشراء بالإنجليزية (Hero Button EN)
            </label>

            <input
              type="text"
              value={content.hero_button_text_en || ''}
              onChange={(e) =>
                handleChange('hero_button_text_en', e.target.value)
              }
              dir="ltr"
              className="w-full px-3.5 py-2.5 rounded-xl bg-neutral-900 border border-neutral-800 text-white text-xs focus:outline-none focus:border-white transition-colors"
            />
          </div>
        </div>

        <div>
          <label className="block text-xs font-semibold text-neutral-300 mb-1.5">
            رابط صورة البانر الرئيسي (Hero Image URL)
          </label>

          <input
            type="text"
            value={content.hero_image_url}
            onChange={(e) =>
              handleChange('hero_image_url', e.target.value)
            }
            dir="ltr"
            className="w-full px-3.5 py-2.5 rounded-xl bg-neutral-900 border border-neutral-800 text-white text-xs focus:outline-none focus:border-white transition-colors font-mono"
          />
        </div>
      </div>

      {/* 3. Section Titles & CTA Texts */}
      <div className="p-6 rounded-2xl bg-[#0f0f13] border border-neutral-800 space-y-5 shadow-md">
        <h3 className="text-white font-bold text-sm border-b border-neutral-800/80 pb-3">
          عناوين الأقسام الرئيسية في الصفحة الأولى
        </h3>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div>
            <label className="block text-xs font-semibold text-neutral-300 mb-1.5">
              عنوان قسم المميز (Featured Section Title)
            </label>

            <input
              type="text"
              value={content.featured_section_title}
              onChange={(e) =>
                handleChange(
                  'featured_section_title',
                  e.target.value
                )
              }
              className="w-full px-3.5 py-2.5 rounded-xl bg-neutral-900 border border-neutral-800 text-white text-xs focus:outline-none focus:border-white transition-colors"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-neutral-300 mb-1.5">
              عنوان قسم وصل حديثًا (New Arrivals Title)
            </label>

            <input
              type="text"
              value={content.new_arrivals_section_title}
              onChange={(e) =>
                handleChange(
                  'new_arrivals_section_title',
                  e.target.value
                )
              }
              className="w-full px-3.5 py-2.5 rounded-xl bg-neutral-900 border border-neutral-800 text-white text-xs focus:outline-none focus:border-white transition-colors"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-neutral-300 mb-1.5">
              عنوان قسم الأقسام (Categories Title)
            </label>

            <input
              type="text"
              value={content.categories_section_title}
              onChange={(e) =>
                handleChange(
                  'categories_section_title',
                  e.target.value
                )
              }
              className="w-full px-3.5 py-2.5 rounded-xl bg-neutral-900 border border-neutral-800 text-white text-xs focus:outline-none focus:border-white transition-colors"
            />
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-2">
          <div>
            <label className="block text-xs font-semibold text-neutral-300 mb-1.5">
              عنوان بانر التواصل والدعوة (CTA Title)
            </label>

            <input
              type="text"
              value={content.cta_title}
              onChange={(e) =>
                handleChange('cta_title', e.target.value)
              }
              className="w-full px-3.5 py-2.5 rounded-xl bg-neutral-900 border border-neutral-800 text-white text-xs focus:outline-none focus:border-white transition-colors"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-neutral-300 mb-1.5">
              نص الدعوة التفصيلي (CTA Description Text)
            </label>

            <input
              type="text"
              value={content.cta_text}
              onChange={(e) =>
                handleChange('cta_text', e.target.value)
              }
              className="w-full px-3.5 py-2.5 rounded-xl bg-neutral-900 border border-neutral-800 text-white text-xs focus:outline-none focus:border-white transition-colors"
            />
          </div>
        </div>
      </div>

      {/* 4. Editorial Promo Section */}
      <div className="p-6 rounded-2xl bg-[#0f0f13] border border-neutral-800 space-y-5 shadow-md">
        <div className="flex items-center gap-2 text-white font-bold text-sm border-b border-neutral-800/80 pb-3">
          <Sparkles className="w-4 h-4 text-neutral-300" />
          <span>بانر الـ Editorial في الصفحة الرئيسية (Editorial Promo)</span>
        </div>

        <p className="text-xs text-neutral-400 leading-relaxed">
          التحكم في النصوص والصورة الموجودة بجانب قسم
          &quot;More Than Just Clothes / It&apos;s a Presence&quot; في الصفحة الرئيسية.
        </p>

        {/* Subtitle */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-semibold text-neutral-300 mb-1.5">
              النص الفرعي بالعربية (Editorial Subtitle AR)
            </label>

            <input
              type="text"
              value={content.editorial_subtitle_ar || ''}
              onChange={(e) =>
                handleChange(
                  'editorial_subtitle_ar',
                  e.target.value
                )
              }
              className="w-full px-3.5 py-2.5 rounded-xl bg-neutral-900 border border-neutral-800 text-white text-xs focus:outline-none focus:border-white transition-colors"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-neutral-300 mb-1.5">
              النص الفرعي بالإنجليزية (Editorial Subtitle EN)
            </label>

            <input
              type="text"
              value={content.editorial_subtitle_en || ''}
              onChange={(e) =>
                handleChange(
                  'editorial_subtitle_en',
                  e.target.value
                )
              }
              dir="ltr"
              className="w-full px-3.5 py-2.5 rounded-xl bg-neutral-900 border border-neutral-800 text-white text-xs focus:outline-none focus:border-white transition-colors"
            />
          </div>
        </div>

        {/* Title */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-semibold text-neutral-300 mb-1.5">
              العنوان بالعربية (Editorial Title AR)
            </label>

            <input
              type="text"
              value={content.editorial_title_ar || ''}
              onChange={(e) =>
                handleChange(
                  'editorial_title_ar',
                  e.target.value
                )
              }
              className="w-full px-3.5 py-2.5 rounded-xl bg-neutral-900 border border-neutral-800 text-white text-xs focus:outline-none focus:border-white transition-colors"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-neutral-300 mb-1.5">
              العنوان بالإنجليزية (Editorial Title EN)
            </label>

            <input
              type="text"
              value={content.editorial_title_en || ''}
              onChange={(e) =>
                handleChange(
                  'editorial_title_en',
                  e.target.value
                )
              }
              dir="ltr"
              className="w-full px-3.5 py-2.5 rounded-xl bg-neutral-900 border border-neutral-800 text-white text-xs focus:outline-none focus:border-white transition-colors"
            />
          </div>
        </div>

        {/* Description */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-semibold text-neutral-300 mb-1.5">
              الوصف بالعربية (Editorial Description AR)
            </label>

            <textarea
              rows={4}
              value={content.editorial_description_ar || ''}
              onChange={(e) =>
                handleChange(
                  'editorial_description_ar',
                  e.target.value
                )
              }
              className="w-full px-3.5 py-2.5 rounded-xl bg-neutral-900 border border-neutral-800 text-white text-xs focus:outline-none focus:border-white transition-colors leading-relaxed resize-y"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-neutral-300 mb-1.5">
              الوصف بالإنجليزية (Editorial Description EN)
            </label>

            <textarea
              rows={4}
              value={content.editorial_description_en || ''}
              onChange={(e) =>
                handleChange(
                  'editorial_description_en',
                  e.target.value
                )
              }
              dir="ltr"
              className="w-full px-3.5 py-2.5 rounded-xl bg-neutral-900 border border-neutral-800 text-white text-xs focus:outline-none focus:border-white transition-colors leading-relaxed resize-y"
            />
          </div>
        </div>

        {/* Button Text */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-semibold text-neutral-300 mb-1.5">
              نص الزر بالعربية (Editorial Button AR)
            </label>

            <input
              type="text"
              value={content.editorial_button_text_ar || ''}
              onChange={(e) =>
                handleChange(
                  'editorial_button_text_ar',
                  e.target.value
                )
              }
              className="w-full px-3.5 py-2.5 rounded-xl bg-neutral-900 border border-neutral-800 text-white text-xs focus:outline-none focus:border-white transition-colors"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-neutral-300 mb-1.5">
              نص الزر بالإنجليزية (Editorial Button EN)
            </label>

            <input
              type="text"
              value={content.editorial_button_text_en || ''}
              onChange={(e) =>
                handleChange(
                  'editorial_button_text_en',
                  e.target.value
                )
              }
              dir="ltr"
              className="w-full px-3.5 py-2.5 rounded-xl bg-neutral-900 border border-neutral-800 text-white text-xs focus:outline-none focus:border-white transition-colors"
            />
          </div>
        </div>

        {/* Image Upload + URL */}
        <div className="space-y-4">
          <div>
            <label className="block text-xs font-semibold text-neutral-300 mb-1.5">
              صورة الـ Editorial (Editorial Image)
            </label>

            <div className="flex flex-col sm:flex-row gap-3">
              <label
                className={`flex-1 min-h-[46px] px-4 py-3 rounded-xl border border-neutral-800 bg-neutral-900 hover:border-neutral-600 transition-colors flex items-center justify-center gap-2 text-xs font-bold text-neutral-200 cursor-pointer ${
                  isUploadingImage
                    ? 'opacity-50 pointer-events-none'
                    : ''
                }`}
              >
                {isUploadingImage ? (
                  <>
                    <RefreshCw className="w-4 h-4 animate-spin" />
                    <span>جاري رفع الصورة...</span>
                  </>
                ) : (
                  <>
                    <Upload className="w-4 h-4" />
                    <span>اختيار صورة من الجهاز</span>
                  </>
                )}

                <input
                  type="file"
                  accept="image/*"
                  onChange={handleUploadEditorialImage}
                  disabled={isUploadingImage}
                  className="hidden"
                />
              </label>

              <div className="flex-1 min-h-[46px] px-4 py-3 rounded-xl border border-neutral-800 bg-neutral-900 flex items-center gap-2 text-xs text-neutral-400">
                <ImageIcon className="w-4 h-4 shrink-0" />
                <span>
                  اختر صورة وسيتم رفعها تلقائيًا إلى Storage
                </span>
              </div>
            </div>

            <button
              type="button"
              onClick={handleOptimizeCurrentEditorialImage}
              disabled={isUploadingImage || !content.editorial_image_url}
              className="w-full py-3 px-4 rounded-xl border border-emerald-900 bg-emerald-950/40 hover:bg-emerald-950/70 text-emerald-200 text-xs font-bold flex items-center justify-center gap-2 transition-colors disabled:opacity-50 cursor-pointer disabled:cursor-not-allowed"
            >
              {isUploadingImage ? (
                <RefreshCw className="w-4 h-4 animate-spin" />
              ) : (
                <Sparkles className="w-4 h-4" />
              )}
              <span>{isUploadingImage ? 'جاري ضغط ورفع الصورة...' : 'تحسين الصورة الحالية وتحويلها إلى WebP'}</span>
            </button>
          </div>

          {content.editorial_image_url && (
            <div className="rounded-xl overflow-hidden border border-neutral-800 bg-black">
              <div className="aspect-[16/7] sm:aspect-[16/6]">
                <img
                  src={content.editorial_image_url}
                  alt="Editorial Preview"
                  referrerPolicy="no-referrer"
                  onError={(e) => {
                    const target = e.currentTarget;
                    if (target.src.endsWith('/placeholder-product.svg')) return;
                    target.src = '/placeholder-product.svg';
                  }}
                  className="w-full h-full object-cover"
                />
              </div>
            </div>
          )}

          <div>
            <label className="block text-xs font-semibold text-neutral-300 mb-1.5">
              رابط صورة الـ Editorial (Editorial Image URL)
            </label>

            <input
              type="text"
              value={content.editorial_image_url || ''}
              onChange={(e) =>
                handleChange(
                  'editorial_image_url',
                  e.target.value
                )
              }
              dir="ltr"
              placeholder="/images/hero_streetwear_editorial_1790342899745.jpg"
              className="w-full px-3.5 py-2.5 rounded-xl bg-neutral-900 border border-neutral-800 text-white text-xs focus:outline-none focus:border-white transition-colors font-mono"
            />

            <p className="text-[10px] text-neutral-400 mt-1.5">
              يمكنك وضع مسار صورة موجودة بالفعل أو رابط صورة مباشر، أو اختيار صورة من جهازك ورفعها إلى Storage.
            </p>
          </div>
        </div>
      </div>

      {/* 5. Pages Text (About & Contact) */}
      <div className="p-6 rounded-2xl bg-[#0f0f13] border border-neutral-800 space-y-5 shadow-md">
        <h3 className="text-white font-bold text-sm border-b border-neutral-800/80 pb-3">
          نصوص صفحات الموقع (About & Contact)
        </h3>

        <div>
          <label className="block text-xs font-semibold text-neutral-300 mb-1.5">
            مقدمة صفحة من نحن (About Page Text)
          </label>

          <textarea
            rows={2}
            value={content.about_text}
            onChange={(e) =>
              handleChange('about_text', e.target.value)
            }
            className="w-full px-3.5 py-2.5 rounded-xl bg-neutral-900 border border-neutral-800 text-white text-xs focus:outline-none focus:border-white transition-colors leading-relaxed"
          />
        </div>

        <div>
          <label className="block text-xs font-semibold text-neutral-300 mb-1.5">
            قصة البراند والخامات بالتفصيل (Brand Story & Fabrics)
          </label>

          <textarea
            rows={3}
            value={content.about_story}
            onChange={(e) =>
              handleChange('about_story', e.target.value)
            }
            className="w-full px-3.5 py-2.5 rounded-xl bg-neutral-900 border border-neutral-800 text-white text-xs focus:outline-none focus:border-white transition-colors leading-relaxed"
          />
        </div>

        <div>
          <label className="block text-xs font-semibold text-neutral-300 mb-1.5">
            نص صفحة تواصل معنا (Contact Page Text)
          </label>

          <textarea
            rows={2}
            value={content.contact_text}
            onChange={(e) =>
              handleChange('contact_text', e.target.value)
            }
            className="w-full px-3.5 py-2.5 rounded-xl bg-neutral-900 border border-neutral-800 text-white text-xs focus:outline-none focus:border-white transition-colors leading-relaxed"
          />
        </div>
      </div>

      {/* 6. Policies & Footer Texts */}
      <div className="p-6 rounded-2xl bg-[#0f0f13] border border-neutral-800 space-y-5 shadow-md">
        <h3 className="text-white font-bold text-sm border-b border-neutral-800/80 pb-3">
          سياسات المتجر، الشحن، والفوتر (Policies & Footer)
        </h3>

        {/* Shipping */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-semibold text-neutral-300 mb-1.5">
              نص الشحن والتوصيل بالعربية (Shipping Text AR)
            </label>

            <input
              type="text"
              value={content.shipping_text}
              onChange={(e) =>
                handleChange('shipping_text', e.target.value)
              }
              className="w-full px-3.5 py-2.5 rounded-xl bg-neutral-900 border border-neutral-800 text-white text-xs focus:outline-none focus:border-white transition-colors"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-neutral-300 mb-1.5">
              نص الشحن والتوصيل بالإنجليزية (Shipping Text EN)
            </label>

            <input
              type="text"
              value={content.shipping_text_en || ''}
              onChange={(e) =>
                handleChange('shipping_text_en', e.target.value)
              }
              dir="ltr"
              className="w-full px-3.5 py-2.5 rounded-xl bg-neutral-900 border border-neutral-800 text-white text-xs focus:outline-none focus:border-white transition-colors"
            />
          </div>
        </div>

        {/* Inspection */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-semibold text-neutral-300 mb-1.5">
              نص المعاينة المجانية بالعربية (Inspection Text AR)
            </label>

            <input
              type="text"
              value={content.inspection_text}
              onChange={(e) =>
                handleChange('inspection_text', e.target.value)
              }
              className="w-full px-3.5 py-2.5 rounded-xl bg-neutral-900 border border-neutral-800 text-white text-xs focus:outline-none focus:border-white transition-colors"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-neutral-300 mb-1.5">
              نص المعاينة المجانية بالإنجليزية (Inspection Text EN)
            </label>

            <input
              type="text"
              value={content.inspection_text_en || ''}
              onChange={(e) =>
                handleChange('inspection_text_en', e.target.value)
              }
              dir="ltr"
              className="w-full px-3.5 py-2.5 rounded-xl bg-neutral-900 border border-neutral-800 text-white text-xs focus:outline-none focus:border-white transition-colors"
            />
          </div>
        </div>

        {/* Exchange Policy */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-semibold text-neutral-300 mb-1.5">
              سياسة استبدال المقاس بالعربية (Exchange Policy AR)
            </label>

            <input
              type="text"
              value={content.exchange_policy}
              onChange={(e) =>
                handleChange('exchange_policy', e.target.value)
              }
              className="w-full px-3.5 py-2.5 rounded-xl bg-neutral-900 border border-neutral-800 text-white text-xs focus:outline-none focus:border-white transition-colors"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-neutral-300 mb-1.5">
              سياسة استبدال المقاس بالإنجليزية (Exchange Policy EN)
            </label>

            <input
              type="text"
              value={content.exchange_policy_en || ''}
              onChange={(e) =>
                handleChange('exchange_policy_en', e.target.value)
              }
              dir="ltr"
              className="w-full px-3.5 py-2.5 rounded-xl bg-neutral-900 border border-neutral-800 text-white text-xs focus:outline-none focus:border-white transition-colors"
            />
          </div>
        </div>

        {/* Return Policy */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-semibold text-neutral-300 mb-1.5">
              سياسة الإرجاع بالعربية (Return Policy AR)
            </label>

            <input
              type="text"
              value={content.return_policy}
              onChange={(e) =>
                handleChange('return_policy', e.target.value)
              }
              className="w-full px-3.5 py-2.5 rounded-xl bg-neutral-900 border border-neutral-800 text-white text-xs focus:outline-none focus:border-white transition-colors"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-neutral-300 mb-1.5">
              سياسة الإرجاع بالإنجليزية (Return Policy EN)
            </label>

            <input
              type="text"
              value={content.return_policy_en || ''}
              onChange={(e) =>
                handleChange('return_policy_en', e.target.value)
              }
              dir="ltr"
              className="w-full px-3.5 py-2.5 rounded-xl bg-neutral-900 border border-neutral-800 text-white text-xs focus:outline-none focus:border-white transition-colors"
            />
          </div>
        </div>

        {/* COD + Footer */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-semibold text-neutral-300 mb-1.5">
              نص الدفع عند الاستلام بالعربية (COD Text AR)
            </label>

            <input
              type="text"
              value={content.cod_text}
              onChange={(e) =>
                handleChange('cod_text', e.target.value)
              }
              className="w-full px-3.5 py-2.5 rounded-xl bg-neutral-900 border border-neutral-800 text-white text-xs focus:outline-none focus:border-white transition-colors"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-neutral-300 mb-1.5">
              نص الدفع عند الاستلام بالإنجليزية (COD Text EN)
            </label>

            <input
              type="text"
              value={content.cod_text_en || ''}
              onChange={(e) =>
                handleChange('cod_text_en', e.target.value)
              }
              dir="ltr"
              className="w-full px-3.5 py-2.5 rounded-xl bg-neutral-900 border border-neutral-800 text-white text-xs focus:outline-none focus:border-white transition-colors"
            />
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-semibold text-neutral-300 mb-1.5">
              نبذة أسفل الصفحة في الفوتر بالعربية (Footer Text AR)
            </label>

            <input
              type="text"
              value={content.footer_text}
              onChange={(e) =>
                handleChange('footer_text', e.target.value)
              }
              className="w-full px-3.5 py-2.5 rounded-xl bg-neutral-900 border border-neutral-800 text-white text-xs focus:outline-none focus:border-white transition-colors"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-neutral-300 mb-1.5">
              نبذة أسفل الصفحة في الفوتر بالإنجليزية (Footer Text EN)
            </label>

            <input
              type="text"
              value={content.footer_text_en || ''}
              onChange={(e) =>
                handleChange('footer_text_en', e.target.value)
              }
              dir="ltr"
              className="w-full px-3.5 py-2.5 rounded-xl bg-neutral-900 border border-neutral-800 text-white text-xs focus:outline-none focus:border-white transition-colors"
            />
          </div>
        </div>
      </div>

      {/* Save Button */}
      <div className="pt-2 flex justify-end">
        <button
          type="submit"
          disabled={isSaving}
          className="py-3 px-8 rounded-xl bg-white hover:bg-neutral-200 text-black font-extrabold text-sm transition-all shadow-lg flex items-center gap-2 cursor-pointer disabled:opacity-50"
        >
          <Save className="w-4 h-4" />
          <span>
            {isSaving
              ? 'جاري الحفظ...'
              : 'حفظ التعديلات في Supabase'}
          </span>
        </button>
      </div>
    </form>
  );
};