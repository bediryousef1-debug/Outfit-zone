/**
 * The store's one size estimate.
 *
 * These are the functions the size guide page (/guides/size-calculator) has used
 * since it went in with the buying guides. The product-page calculator calls the
 * same functions on purpose: a customer who reads the guide page and then opens a
 * product page must not be told two different sizes for the same height and
 * weight. Change the numbers here and both places change together.
 *
 * Each estimate also reports where the rule landed on a boundary ("this weight
 * is 2 kg under the top of the L band"), which is the only thing the customer's
 * snug / roomy preference is allowed to act on. The bands and the shoe table
 * live here and nowhere else.
 */

export interface EstimateEdge {
  /** What the customer is sitting on the edge of: a measurement or a height threshold. */
  on: 'measure' | 'height';
  /** Which way the neighbouring size is. */
  side: 'up' | 'down';
}

export interface TopEstimate {
  size: string;
  note: string;
  /** Empty when the measurement sits in the middle of its band. */
  edges: EstimateEdge[];
}

/** The weight bands, in kg, and the letters in order. One table each. */
export const WEIGHT_BANDS: Array<[number, string]> = [
  [60, 'S'],
  [70, 'M'],
  [82, 'L'],
  [95, 'XL'],
  [Number.POSITIVE_INFINITY, 'XXL'],
];

export const SIZE_ORDER = ['XS', 'S', 'M', 'L', 'XL', 'XXL', '3XL'];

/**
 * A weight within 4% of a band limit (and never less than 2 kg) is sitting on
 * the edge of that band: one size up or down would still be a fair answer, and
 * that is where the customer's preference gets to decide.
 */
function weightEdge(weightKg: number): EstimateEdge | null {
  const margin = Math.max(2, weightKg * 0.04);
  const index = WEIGHT_BANDS.findIndex(([limit]) => weightKg < limit);
  if (index < 0) return null;
  const upper = WEIGHT_BANDS[index][0];
  const lower = index === 0 ? 0 : WEIGHT_BANDS[index - 1][0];
  if (Number.isFinite(upper) && upper - weightKg <= margin) return { on: 'measure', side: 'up' };
  if (lower > 0 && weightKg - lower <= margin) return { on: 'measure', side: 'down' };
  return null;
}

/** The height nudge fires at 185 cm and 165 cm; within 2.5 cm of one is its edge. */
function heightEdge(heightCm: number): EstimateEdge | null {
  if (heightCm >= 185 && heightCm <= 187.5) return { on: 'height', side: 'down' };
  if (heightCm <= 165 && heightCm >= 162.5) return { on: 'height', side: 'up' };
  return null;
}

function clampIndex(index: number): number {
  return Math.max(0, Math.min(SIZE_ORDER.length - 1, index));
}

/** Men's tops: a coarse estimate from weight, nudged by height. */
export function estimateTopSize(heightCm: number, weightKg: number, isAr: boolean): TopEstimate | null {
  if (!heightCm || !weightKg) return null;
  const size = WEIGHT_BANDS.find(([limit]) => weightKg < limit)?.[1] || 'XXL';
  let index = SIZE_ORDER.indexOf(size);

  const edges: EstimateEdge[] = [];
  const fromWeight = weightEdge(weightKg);
  if (fromWeight) edges.push(fromWeight);
  const fromHeight = heightEdge(heightCm);
  if (fromHeight) edges.push(fromHeight);

  if (heightCm >= 185) index += 1;
  else if (heightCm <= 165) index -= 1;
  index = clampIndex(index);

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
  return { size: SIZE_ORDER[index], note, edges };
}

/** The shoe table: foot length in cm to the nearest common EU size. */
const SHOE_TABLE: Array<[number, string]> = [
  [24.2, '38'],
  [24.7, '39'],
  [25.2, '40'],
  [25.7, '41'],
  [26.2, '42'],
  [27.0, '43'],
  [27.7, '44'],
  [28.5, '45'],
  [29.2, '46'],
  // The slider runs to 36 cm because the store sells past 45, and the table has
  // to keep telling the truth across the whole range: one EU size is two thirds
  // of a centimetre of last, which is the same 0.7 cm step the rows above use.
  [30.0, '47'],
  [30.7, '48'],
  [31.4, '49'],
  [32.1, '50'],
  [32.8, '51'],
  [33.5, '52'],
];

export interface ShoeEstimate {
  size: string;
  edges: EstimateEdge[];
}

/** Shoe size from foot length, plus where the foot sits on the table's limits. */
export function estimateShoe(footCm: number): ShoeEstimate | null {
  if (!footCm) return null;
  let previous = 0;
  for (const [limit, size] of SHOE_TABLE) {
    if (footCm <= limit) {
      const edges: EstimateEdge[] = [];
      if (limit - footCm <= 0.15) edges.push({ on: 'measure', side: 'up' });
      else if (previous > 0 && footCm - previous <= 0.15) edges.push({ on: 'measure', side: 'down' });
      return { size, edges };
    }
    previous = limit;
  }
  // Above the table's last limit the answer is the top size it covers, not the
  // string '46+': the ladder resolver compares sizes numerically, and '46+' is
  // not a number, so it used to fall through to the bottom of the item's ladder
  // and answer 38 for a 33 cm foot. The edge flag keeps the "or above" meaning
  // in the panel's explanation.
  return { size: SHOE_TABLE[SHOE_TABLE.length - 1][1], edges: [{ on: 'measure', side: 'up' }] };
}

/** Shoe size from foot length in cm, rounded to the nearest common EU size. */
export function estimateShoeSize(footCm: number): string | null {
  return estimateShoe(footCm)?.size ?? null;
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
  const size = WEIGHT_BANDS.find(([limit]) => weightKg < limit)?.[1] || 'XXL';
  let index = SIZE_ORDER.indexOf(size);

  const edges: EstimateEdge[] = [];
  const fromWeight = weightEdge(weightKg);
  if (fromWeight) edges.push(fromWeight);
  if (heightCm >= 185 && heightCm <= 187.5) edges.push({ on: 'height', side: 'down' });

  if (heightCm >= 185) index += 1;
  index = clampIndex(index);

  const note = isAr
    ? 'تقدير من الوزن، والطول بيزوّد مقاس واحد بس لو الوزن عالي أصلاً.'
    : 'Estimated from weight; height only adds a size when the weight is already high.';
  return { size: SIZE_ORDER[index], note, edges };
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
