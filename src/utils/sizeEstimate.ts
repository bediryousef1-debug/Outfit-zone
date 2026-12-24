/**
 * The store's one size estimate.
 *
 * These are the functions the size guide page (/guides/size-calculator) has used
 * since it went in with the buying guides. The product-page calculator calls the
 * same functions on purpose: a customer who reads the guide page and then opens a
 * product page must not be told two different sizes for the same height and
 * weight. Change the numbers here and both places change together.
 */

export interface TopEstimate {
  size: string;
  note: string;
}

/** Men's tops: a coarse estimate from weight, nudged by height. */
export function estimateTopSize(heightCm: number, weightKg: number, isAr: boolean): TopEstimate | null {
  if (!heightCm || !weightKg) return null;
  const bands: Array<[number, string]> = [
    [60, 'S'],
    [70, 'M'],
    [82, 'L'],
    [95, 'XL'],
    [Number.POSITIVE_INFINITY, 'XXL'],
  ];
  let size = bands.find(([limit]) => weightKg < limit)?.[1] || 'XXL';
  const order = ['XS', 'S', 'M', 'L', 'XL', 'XXL', '3XL'];
  let index = order.indexOf(size);
  if (heightCm >= 185) index += 1;
  else if (heightCm <= 165) index -= 1;
  index = Math.max(0, Math.min(order.length - 1, index));
  const note = isAr
    ? heightCm >= 185
      ? 'الطول بياخد مقاس أكبر عادةً في القصّات المظبوطة.'
      : heightCm <= 165
        ? 'الطول القصير بيخلي المقاس الأصغر أنسب في القصّات المظبوطة.'
        : 'تقدير مبني على الوزن مع تعديل بسيط للطول.'
    : heightCm >= 185
      ? 'Taller frames usually take one size up in regular cuts.'
      : heightCm <= 165
        ? 'Shorter frames usually fit better one size down in regular cuts.'
        : 'Estimate based on weight with a slight adjustment for height.';
  return { size: order[index], note };
}

/** Shoe size from foot length in cm, rounded to the nearest common EU size. */
export function estimateShoeSize(footCm: number): string | null {
  if (!footCm) return null;
  const table: Array<[number, string]> = [
    [24.2, '38'],
    [24.7, '39'],
    [25.2, '40'],
    [25.7, '41'],
    [26.2, '42'],
    [27.0, '43'],
    [27.7, '44'],
    [28.5, '45'],
    [29.2, '46'],
  ];
  for (const [limit, size] of table) {
    if (footCm <= limit) return size;
  }
  return '46+';
}

/** S, M, L, XL, 2XL ... 6XL in order. Anything else returns -1. */
export function ladderIndex(size: string): number {
  const s = normaliseSize(size);
  if (!s) return -1;
  if (s === 'S') return 0;
  if (s === 'M') return 1;
  if (s === 'L') return 2;
  if (s === 'XL') return 3;
  const m = /^(\d)XL$/.exec(s);
  if (m) return 2 + Number(m[1]);
  return -1;
}

/** XXXXL -> 4XL, XXXL -> 3XL, XXL -> 2XL, lowercase -> upper. */
export function normaliseSize(size: string): string {
  const s = String(size || '').trim().toUpperCase().replace(/\s+/g, '');
  if (!s) return '';
  const m = /^(X{2,5})L$/.exec(s);
  if (m) return `${m[1].length}XL`;
  return s;
}

/**
 * Trousers.
 *
 * Weight drives the base size, the same weight bands as the tops estimate.
 * Height never moves it down, and only moves it up when the weight is already
 * high - his rule: 3/3 goes to 32, 3/2 stays at 30. Tops keep the two-way height
 * nudge they have always had; this path does not.
 */
export function estimateBottomSize(heightCm: number, weightKg: number, isAr: boolean): TopEstimate | null {
  if (!heightCm || !weightKg) return null;
  const bands: Array<[number, string]> = [
    [60, 'S'],
    [70, 'M'],
    [82, 'L'],
    [95, 'XL'],
    [Number.POSITIVE_INFINITY, 'XXL'],
  ];
  let size = bands.find(([limit]) => weightKg < limit)?.[1] || 'XXL';
  const order = ['XS', 'S', 'M', 'L', 'XL', 'XXL', '3XL'];
  let index = order.indexOf(size);
  if (heightCm >= 185) index += 1;
  index = Math.max(0, Math.min(order.length - 1, index));
  const note = isAr
    ? 'تقدير من الوزن، والطول بيزوّد مقاس واحد بس لو الوزن عالي أصلاً.'
    : 'Estimated from weight; height only adds a size when the weight is already high.';
  return { size: order[index], note };
}

/** The next size above this one on the product's own ladder, or null at the top. */
export function stepUpRung(size: string, ladder: string[]): string | null {
  const idx = ladder.indexOf(size);
  if (idx < 0 || idx >= ladder.length - 1) return null;
  return ladder[idx + 1];
}

/** A standard waist ladder, for the guide page which has no product in hand. */
export const WAIST_LADDER = ['28', '30', '32', '34', '36', '38', '40', '42'];

/**
 * Where a letter estimate sits on a waist ladder. The guide page has no product
 * in hand, so the letter is placed by its position on the ladder rather than by
 * inventing a waist measurement.
 */
export function waistForLetter(letter: string, ladder: string[] = WAIST_LADDER): string | null {
  const idx = ladderIndex(letter);
  if (idx < 0 || ladder.length === 0) return null;
  const pos = Math.round((idx / 6) * (ladder.length - 1));
  return ladder[Math.max(0, Math.min(ladder.length - 1, pos))];
}
