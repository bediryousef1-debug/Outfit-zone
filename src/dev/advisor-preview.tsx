import React from 'react';
import { createRoot } from 'react-dom/client';
import { ThemeProvider } from '../context/ThemeContext';
import { LanguageProvider } from '../context/LanguageContext';
import { SizeAdvisor } from '../components/product/SizeAdvisor';
import { SizeCalculatorPage } from '../pages/SizeCalculatorPage';
import { ProductVariant } from '../types';
import '../index.css';

const params = new URLSearchParams(location.search);
const lang = params.get('lang') === 'en' ? 'en' : 'ar';
const theme = params.get('theme') === 'dark' ? 'dark' : 'light';
const oos = params.get('oos') === '1';
const isShoe = params.get('kind') === 'shoe';

document.documentElement.lang = lang;
document.documentElement.dir = lang === 'ar' ? 'rtl' : 'ltr';
localStorage.setItem('oz_lang', lang);
localStorage.setItem('oz_theme', theme);

const sizes = isShoe ? ['40', '41', '42', '43', '44'] : ['S', 'M', 'L', 'XL', '2XL'];
const variants: ProductVariant[] = sizes.map((size, i) => ({
  id: `v-${size}`,
  product_id: 'p-1',
  color: 'أسود',
  color_hex: '#111111',
  size,
  stock_quantity: oos && (size === 'XL' || size === '43') ? 0 : 12 - i,
}));

createRoot(document.getElementById('root')!).render(
  <ThemeProvider>
    <LanguageProvider>
      <div className="min-h-screen bg-[#f5f2eb] dark:bg-[#0b0b0e] p-4 sm:p-10 flex justify-center items-start">
        <div
          className={
            params.get('page') === 'guide'
              ? 'w-full'
              : 'w-full max-w-md rounded-3xl border border-black/10 dark:border-white/10 bg-white dark:bg-[#101014] p-5'
          }
        >
          {params.get('page') === 'guide' ? (
            <SizeCalculatorPage onNavigate={() => {}} />
          ) : (
            <SizeAdvisor
              variant="sheet"
              kinds={[isShoe ? 'shoe' : 'top']}
              variants={variants}
              color="أسود"
              product={{
                name: lang === 'ar' ? 'هودي أوفرسايز قطن ثقيل' : 'Heavyweight oversized hoodie',
                priceLabel: lang === 'ar' ? '749 جنيه' : '749 EGP',
              }}
              onSelectSize={() => {}}
              onAddToBag={() => {}}
            />
          )}
        </div>
      </div>
    </LanguageProvider>
  </ThemeProvider>
);
