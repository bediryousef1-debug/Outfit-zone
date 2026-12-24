import type { Product } from '../types';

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
