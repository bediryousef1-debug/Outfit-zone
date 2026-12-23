import type { Product } from '../types';
import { PRODUCT_DETAILS_EN } from '../data/en-catalog-details';

const looksLikeUrl = (value: string | null | undefined): boolean =>
  Boolean(value && /^https?:\/\//i.test(value.trim()));

/**
 * The product description in the active language.
 *
 * Order: the English column in Supabase, then the English catalogue table for
 * rows whose column is still empty, then the Arabic copy as a last resort.
 */
export function getLocalizedProductDescription(
  product: Pick<Product, 'slug' | 'description' | 'description_en'> | null | undefined,
  lang: 'ar' | 'en'
): string {
  const arabic = (product?.description || '').trim();
  if (lang !== 'en') return arabic;
  const stored = (product?.description_en || '').trim();
  if (stored && !looksLikeUrl(stored)) return stored;
  const catalog = product?.slug ? PRODUCT_DETAILS_EN[product.slug]?.description : '';
  return (catalog || '').trim() || arabic;
}

/**
 * The fabric line in the active language.
 *
 * `fabric_details_en` is also used by the admin as the supplier link for some
 * rows, so a value that is a URL is never printed as copy.
 */
export function getLocalizedFabricDetails(
  product: Pick<Product, 'slug' | 'fabric_details' | 'fabric_details_en'> | null | undefined,
  lang: 'ar' | 'en'
): string {
  const arabic = (product?.fabric_details || '').trim();
  if (lang !== 'en') return arabic;
  const stored = (product?.fabric_details_en || '').trim();
  if (stored && !looksLikeUrl(stored)) return stored;
  const catalog = product?.slug ? PRODUCT_DETAILS_EN[product.slug]?.fabric : '';
  return (catalog || '').trim() || arabic;
}
