import React from 'react';
import { useTheme } from '../context/ThemeContext';
import { useLanguage } from '../context/LanguageContext';
import { POLICY_PAGES, type PolicyKey } from '../data/pageSeo';

interface PolicyPageProps {
  policy: PolicyKey;
  onNavigate: (path: string) => void;
}

const CONTENT = POLICY_PAGES;

export const PolicyPage: React.FC<PolicyPageProps> = ({ policy, onNavigate }) => {
  const { isDark } = useTheme();
  const { language } = useLanguage();
  const isAr = language === 'ar';
  const data = CONTENT[policy];

  const otherPolicies: { key: PolicyKey; label: string }[] = [
    { key: 'returns', label: 'سياسة الاسترجاع' },
    { key: 'shipping', label: 'الشحن والتوصيل' },
    { key: 'exchange', label: 'استبدال المقاس' },
  ].filter((item) => item.key !== policy) as { key: PolicyKey; label: string }[];

  return (
    <div className="max-w-3xl mx-auto px-4 sm:px-6 py-10 sm:py-14 text-right">
      <button
        onClick={() => onNavigate('/')}
        className={`text-xs mb-6 inline-flex items-center gap-1.5 ${isDark ? 'text-neutral-400 hover:text-white' : 'text-neutral-600 hover:text-black'}`}
      >
        ← الرئيسية
      </button>

      <h1 className={`text-2xl sm:text-3xl font-extrabold mb-3 ${isDark ? 'text-white' : 'text-neutral-900'}`}>
        {isAr ? data.title : data.title}
      </h1>

      <p className={`text-sm mb-8 ${isDark ? 'text-neutral-400' : 'text-neutral-600'}`}>
        {data.intro}
      </p>

      <div className="space-y-6">
        {data.sections.map((section) => (
          <section
            key={section.heading}
            className={`rounded-2xl border p-5 ${isDark ? 'border-neutral-800 bg-[#101014]' : 'border-neutral-200 bg-white'}`}
          >
            <h2 className={`text-sm font-bold mb-2 ${isDark ? 'text-white' : 'text-neutral-900'}`}>
              {section.heading}
            </h2>
            <p className={`text-xs leading-relaxed ${isDark ? 'text-neutral-400' : 'text-neutral-600'}`}>
              {section.body}
            </p>
          </section>
        ))}
      </div>

      <div className={`mt-10 pt-6 border-t flex flex-wrap gap-3 ${isDark ? 'border-neutral-800' : 'border-neutral-200'}`}>
        {otherPolicies.map((item) => (
          <button
            key={item.key}
            onClick={() => onNavigate(`/policies/${item.key}`)}
            className={`text-xs px-3.5 py-2 rounded-full border ${isDark ? 'border-neutral-800 text-neutral-300 hover:bg-neutral-900' : 'border-neutral-300 text-neutral-700 hover:bg-neutral-100'}`}
          >
            {item.label}
          </button>
        ))}

        <button
          onClick={() => onNavigate('/contact')}
          className={`text-xs px-3.5 py-2 rounded-full border ${isDark ? 'border-neutral-800 text-neutral-300 hover:bg-neutral-900' : 'border-neutral-300 text-neutral-700 hover:bg-neutral-100'}`}
        >
          تواصل معنا
        </button>
      </div>
    </div>
  );
};
