import { CartItem } from '../types';

/** Category id of "أحذية" (shoes) in the store. The offer only ever touches shoes. */
export const SHOES_CATEGORY_ID = 'ccdbb692-a82e-4976-9360-d105ad6ec6b1';

/** اشتري اتنين وخد 10% — ten percent off the cheaper pair. */
export const PAIRS_OFFER_PERCENT = 10;

export interface PairsOffer {
  /** Total money the offer takes off the cart. */
  discount: number;
  /** The part of the discount that belongs to each cart line, keyed by variant id. */
  byVariant: Record<string, number>;
  /** How many pairs got the discount. */
  pairs: number;
}

export const EMPTY_PAIRS_OFFER: PairsOffer = { discount: 0, byVariant: {}, pairs: 0 };

/** True for a cart line that belongs to the shoes category. */
export function isShoe(item: CartItem): boolean {
  const product: any = item?.product;
  if (!product) return false;
  return (
    product.category_id === SHOES_CATEGORY_ID ||
    product.category?.id === SHOES_CATEGORY_ID ||
    product.category?.slug === 'shoes' ||
    product.category?.name === 'أحذية'
  );
}

/**
 * Buy two pairs, take 10% off the cheaper one.
 *
 * Units are expanded one per quantity, sorted by price, and grouped two by two:
 * in every group the cheaper unit carries the 10%. Three pairs in the cart means
 * one pair discounted (the leftover unit waits for a partner). The discount is
 * returned both as a total and split per cart line so each line can show its own
 * price after the offer.
 */
export function computePairsOffer(items: CartItem[]): PairsOffer {
  const units: { variantId: string; price: number }[] = [];

  for (const item of items) {
    if (!isShoe(item)) continue;
    const quantity = Math.max(0, Math.floor(Number(item.quantity) || 0));
    const price = Number(item.unitPrice) || 0;
    for (let i = 0; i < quantity; i += 1) {
      units.push({ variantId: item.variantId, price });
    }
  }

  if (units.length < 2) return EMPTY_PAIRS_OFFER;

  units.sort((a, b) => a.price - b.price);

  const pairs = Math.floor(units.length / 2);
  const byVariant: Record<string, number> = {};
  let discount = 0;

  for (let i = 0; i < pairs; i += 1) {
    const cheaper = units[i * 2];
    const off = Math.round((cheaper.price * PAIRS_OFFER_PERCENT) / 100);
    if (off <= 0) continue;
    byVariant[cheaper.variantId] = (byVariant[cheaper.variantId] || 0) + off;
    discount += off;
  }

  return { discount, byVariant, pairs };
}
