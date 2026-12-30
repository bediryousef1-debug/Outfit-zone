import type { Product, ProductVariant } from '../types';
import { getLocalizedColorName } from './constants';

/**
 * The product copy in the active language.
 *
 * The English text now lives in the database: description_en and
 * fabric_details_en are filled for every product that had catalogue copy, and
 * the supplier link moved to products.supplier_url (it used to share
 * fabric_details_en, which is why the page could show one and the admin another).
 * Nothing is read from a hardcoded catalogue any more, so what the admin edits
 * is what the page prints.
 *
 * The URL guard stays as a safety net only: if a row ever holds a link in a copy
 * field again, the Arabic line is shown rather than a URL on the page.
 */

const looksLikeUrl = (value: string | null | undefined): boolean =>
  Boolean(value && /^https?:\/\//i.test(value.trim()));

export function getLocalizedProductDescription(
  product: Pick<Product, 'slug' | 'description' | 'description_en'> | null | undefined,
  lang: 'ar' | 'en'
): string {
  const arabic = (product?.description || '').trim();
  if (lang !== 'en') return arabic;
  const stored = (product?.description_en || '').trim();
  if (stored && !looksLikeUrl(stored)) return stored;
  return arabic;
}

export function getLocalizedFabricDetails(
  product: Pick<Product, 'slug' | 'fabric_details' | 'fabric_details_en'> | null | undefined,
  lang: 'ar' | 'en'
): string {
  const arabic = (product?.fabric_details || '').trim();
  if (lang !== 'en') return arabic;
  const stored = (product?.fabric_details_en || '').trim();
  if (stored && !looksLikeUrl(stored)) return stored;
  return arabic;
}

/**
 * Colours and sizes are printed from the variants, never from the stored copy.
 *
 * The stored descriptions came from the supplier lists, so a page could promise
 * "أسود وبرجندي" while only brown was ever imported. The page may understate
 * what it sells, never overstate it: any sentence that states colours or sizes
 * is dropped from the copy, and the real line is derived from the variants.
 */
const COLOUR_CLAIM = /(?:الألوان|اللون|ألوان|\bcolou?rs?\b)\s*[:：]/i;
const SIZE_CLAIM = /(?:المقاسات|مقاسات|المقاس|\bsizes?\b)\s*[:：]/i;
const SIZE_CLAIM_RANGE = /(?:المقاسات|مقاسات|\bsizes?\b)\s+(?:من|بتلبس|from|between)\b/i;

export function stripVariantClaims(text: string | null | undefined): string {
  const raw = String(text || '').trim();
  if (!raw) return '';

  let removedClaim = false;
  const cleaned = raw
    .split('\n')
    .map((line) =>
      line
        .split(/(?<=[.؟!])\s+/)
        .filter((sentence) => {
          const isClaim =
            COLOUR_CLAIM.test(sentence) ||
            SIZE_CLAIM.test(sentence) ||
            SIZE_CLAIM_RANGE.test(sentence);
          if (isClaim) removedClaim = true;
          return !isClaim;
        })
        .join(' ')
        .replace(/[ \t]{2,}/g, ' ')
        .replace(/[ \t]+([,.;:،؛!?؟])/g, '$1')
        .trim()
    )
    .filter(Boolean)
    .join('\n')
    .trim();

  if (!removedClaim) return cleaned;

  // A removed final claim can leave boundary punctuation that the RTL page
  // renders before the English sentence. Trim those edges and leftover spaces.
  return cleaned
    .replace(/^[\s.,;:،؛!?؟|–—·•-]+/, '')
    .replace(/[\s.,;:،؛!?؟|–—·•-]+$/, '')
    .replace(/[ \t]{2,}/g, ' ')
    .trim();
}

const SIZE_ORDER = ['XS', 'S', 'M', 'L', 'XL', '2XL', 'XXL', '3XL', 'XXXL', '4XL', '5XL', '6XL'];
const NO_SIZE_VALUES = ['', '-', '—', 'بدون مقاس', 'بدون قياس', 'متوفر', 'مقاس واحد', 'ون سايز', 'فري سايز', 'one size', 'onesize', 'free size'];

/** A size is a size token: S-XXXXL, 2XL-6XL or a numeric size. A fragrance name in the size column prints nothing. */
const looksLikeSize = (size: string): boolean =>
  /^x{0,4}[sml]$/i.test(size) || /^[2-6]xl$/i.test(size) || /^\d{2}$/.test(size);

/**
 * The variant colour column is not always a colour: the perfume rows carry the
 * fragrance name there ("Sauvage by Dior") and a few rows say «بدون لون».
 * Printing either as «اللون» would be a new wrong claim, so those print nothing.
 */
const NOT_A_COLOUR = /بدون لون|no colou?r/i;
const IS_FRAGRANCE = /عطر|برفان|perfume|fragrance|كولونيا/i;

const realColour = (
  value: string | null | undefined,
  lang: 'ar' | 'en',
  productName?: string | null
): string => {
  const raw = String(value || '').trim();
  if (!raw || /متعدد الألوان|multi/i.test(raw)) return '';
  if (NOT_A_COLOUR.test(raw)) return '';
  if (IS_FRAGRANCE.test(raw) || IS_FRAGRANCE.test(String(productName || ''))) return '';
  return getLocalizedColorName(raw, lang);
};

export function getVariantColourLine(
  variants: ProductVariant[] | null | undefined,
  lang: 'ar' | 'en',
  productName?: string | null
): string {
  const colours = Array.from(
    new Set(
      (variants || [])
        .map((variant) => realColour(variant.color, lang, productName))
        .filter(Boolean)
    )
  );
  if (colours.length === 0) return '';
  if (colours.length === 1) return lang === 'en' ? `Colour: ${colours[0]}` : `اللون: ${colours[0]}`;
  return lang === 'en' ? `Colours: ${colours.join(' / ')}` : `الألوان: ${colours.join('، ')}`;
}

export function getVariantSizeLine(
  variants: ProductVariant[] | null | undefined,
  lang: 'ar' | 'en'
): string {
  const rank = (size: string) => {
    const index = SIZE_ORDER.indexOf(size.toUpperCase());
    if (index >= 0) return index;
    // Numeric sizes (shoe sizes, waist sizes) sort by their number, after the
    // letter sizes, so the printed range is the real first-to-last range.
    const numeric = Number(size.trim());
    if (size.trim() !== '' && Number.isFinite(numeric)) return 1000 + numeric;
    return SIZE_ORDER.length;
  };
  const sizes = Array.from(
    new Set(
      (variants || [])
        .filter((variant) => Number(variant.stock_quantity) > 0)
        .map((variant) => String(variant.size || '').trim())
        .filter((size) => !NO_SIZE_VALUES.includes(size) && looksLikeSize(size))
    )
  ).sort((a, b) => rank(a) - rank(b));
  if (sizes.length === 0) return '';
  const first = sizes[0];
  const last = sizes[sizes.length - 1];
  if (sizes.length === 1) return lang === 'en' ? `Size in stock: ${first}` : `المقاس المتاح: ${first}`;
  return lang === 'en'
    ? `Sizes in stock: ${first} – ${last}`
    : `المقاسات المتاحة: ${first} – ${last}`;
}
