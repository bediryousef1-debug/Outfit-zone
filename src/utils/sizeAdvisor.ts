/**
 * The size advisor's engine.
 *
 * sizeEstimate.ts holds the store's numbers: the weight bands, the shoe table,
 * the trouser rule. This file holds the other half of the same answer - which
 * of the sizes a product actually sells that estimate lands on, and what is in
 * stock there. That code used to sit inside SizeCalculatorSheet; it was moved
 * out unchanged so the sheet, the advisor panel and the size page all run one
 * copy of it and can never tell a customer three different sizes.
 *
 * Nothing here invents a measurement. The store holds no per-garment chest,
 * waist or length table, so the advisor reports the height and weight it was
 * given, the store's own rule, and the size ladder of the item in hand.
 */

import { ProductVariant } from '../types';
import {
  WAIST_LADDER,
  estimateBottomSize,
  estimateShoe,
  estimateTopSize,
  ladderIndex,
  normaliseSize,
  stepUpRung,
} from './sizeEstimate';
import { ChartRow, SupplierSizeChart, chartForProduct, estimateFromChart } from '../data/sizeCharts';

export type AdvisorKind = 'top' | 'bottom' | 'shoe';

/* ------------------------------------------------------------------ */
/* Units                                                               */
/* ------------------------------------------------------------------ */

export const CM_PER_INCH = 2.54;
const KG_PER_LB = 0.45359237;

export function cmToFeetInches(cm: number): { feet: number; inches: number } {
  const totalInches = Math.round(cm / CM_PER_INCH);
  return { feet: Math.floor(totalInches / 12), inches: totalInches % 12 };
}

export function feetInchesToCm(feet: number, inches: number): number {
  return Math.round((feet * 12 + inches) * CM_PER_INCH);
}

export function kgToLb(kg: number): number {
  return Math.round(kg / KG_PER_LB);
}

export function lbToKg(lb: number): number {
  return Math.round(lb * KG_PER_LB * 10) / 10;
}

export function formatHeight(cm: number, unit: 'cm' | 'ftin'): string {
  if (unit === 'cm') return `${Math.round(cm)} cm`;
  const { feet, inches } = cmToFeetInches(cm);
  return `${feet}'${inches}"`;
}

export function formatWeight(kg: number, unit: 'kg' | 'lb'): string {
  if (unit === 'lb') return `${kgToLb(kg)} lb`;
  return `${Math.round(kg)} kg`;
}

export function formatFoot(cm: number, unit: 'cm' | 'in'): string {
  if (unit === 'in') return `${(cm / CM_PER_INCH).toFixed(1)} in`;
  return `${cm.toFixed(1)} cm`;
}

/* ------------------------------------------------------------------ */
/* The ladder a product sells                                          */
/* ------------------------------------------------------------------ */

export interface AdvisorLadder {
  /** Every size the item is sold in, in reading order. */
  sizes: string[];
  /** True when the ladder carries numbers (waist inches, EU shoe sizes). */
  numeric: boolean;
  /** Stock per size. Empty on the size page, which has no product in hand. */
  stock: Record<string, number>;
  /** False on the size page: nothing to check stock against, so nothing is sold out. */
  stockKnown: boolean;
}

export const LETTER_LADDER = ['XS', 'S', 'M', 'L', 'XL', '2XL', '3XL'];
export const SHOE_LADDER = ['38', '39', '40', '41', '42', '43', '44', '45', '46'];

const isNumericSize = (size: string) => /^\d{2,3}$/.test(size.trim());

/**
 * The sizes an item sells, deduplicated and in order: letters by the store's
 * ladder, numbers by value. With no variants (the size page) the standard
 * ladder for the kind stands in.
 */
export function buildLadder(
  variants: ProductVariant[] | undefined,
  kind: AdvisorKind,
  color?: string
): AdvisorLadder {
  const scoped = (variants || []).filter((v) => !color || v.color === color);

  if (scoped.length === 0) {
    const sizes = kind === 'shoe' ? SHOE_LADDER : kind === 'bottom' ? WAIST_LADDER : LETTER_LADDER;
    return { sizes: [...sizes], numeric: kind !== 'top', stock: {}, stockKnown: false };
  }

  const stock: Record<string, number> = {};
  scoped.forEach((v) => {
    const size = (v.size || '').trim();
    if (!size) return;
    stock[size] = (stock[size] || 0) + (Number(v.stock_quantity) || 0);
  });

  const sizes = Object.keys(stock);
  const letters = sizes.filter((s) => ladderIndex(s) >= 0).sort((a, b) => ladderIndex(a) - ladderIndex(b));
  const numbers = sizes.filter(isNumericSize).sort((a, b) => Number(a) - Number(b));
  const other = sizes
    .filter((s) => ladderIndex(s) < 0 && !isNumericSize(s))
    .sort((a, b) => a.localeCompare(b));

  const ordered = [...letters, ...numbers, ...other];
  return { sizes: ordered, numeric: numbers.length > 0 && letters.length === 0, stock, stockKnown: true };
}

/* ------------------------------------------------------------------ */
/* Which size the estimate lands on                                    */
/* ------------------------------------------------------------------ */

export interface AdvisorResolution {
  size: string;
  /** The size shown is not the estimate itself, only the closest one sold. */
  adjusted: boolean;
  /** Above the top of the item's ladder. */
  atTop: boolean;
  /** Below the bottom of the item's ladder. */
  atBottom: boolean;
  outOfStock: boolean;
  inStockSize: string | null;
  /** The trousers rule added one rung on a numeric waist ladder. */
  stepped: boolean;
  /** The customer's fit preference moved the answer one rung. */
  moved: 'up' | 'down' | null;
  /** The size the store's rule landed on, before the preference moved it. */
  baseSize: string;
}

export function resolveSize(
  estimate: string | null,
  ladder: AdvisorLadder,
  kind: AdvisorKind,
  /** -1 or +1 when the customer's fit preference gets to move the answer. */
  preferenceDelta = 0
): AdvisorResolution | null {
  if (!estimate) return null;
  const { sizes, stock } = ladder;
  if (sizes.length === 0) return null;

  const numericSizes = sizes.filter(isNumericSize).sort((a, b) => Number(a) - Number(b));
  const letterSizes = sizes
    .filter((s) => ladderIndex(s) >= 0)
    .sort((a, b) => ladderIndex(a) - ladderIndex(b));

  const pool = kind === 'shoe' ? numericSizes : letterSizes.length > 0 ? letterSizes : numericSizes;
  if (pool.length === 0) return null;

  const target = normaliseSize(estimate);
  const exact = pool.find((s) => normaliseSize(s) === target);

  let chosen = exact || pool[0];
  let adjusted = false;
  let atTop = false;
  let atBottom = false;

  if (!exact) {
    adjusted = true;
    if (letterSizes.length > 0 && ladderIndex(estimate) >= 0) {
      const idx = ladderIndex(estimate);
      const top = ladderIndex(pool[pool.length - 1]);
      const bottom = ladderIndex(pool[0]);
      if (idx > top) {
        chosen = pool[pool.length - 1];
        atTop = true;
        adjusted = false;
      } else if (idx < bottom) {
        chosen = pool[0];
        atBottom = true;
        adjusted = false;
      } else {
        chosen = pool.reduce(
          (best, s) => (Math.abs(ladderIndex(s) - idx) < Math.abs(ladderIndex(best) - idx) ? s : best),
          pool[0]
        );
      }
    } else if (kind === 'shoe' && isNumericSize(estimate) && numericSizes.length > 0) {
      // A numeric estimate on a numeric ladder compares numbers. The letter
      // ladder below cannot place a size above its own top, so a 33 cm foot on
      // a product that sells 41 to 45 used to land on 41, the smallest size the
      // product has, instead of 45, the largest.
      const target = Number(normaliseSize(estimate));
      const top = numericSizes[numericSizes.length - 1];
      const bottom = numericSizes[0];
      if (target > Number(normaliseSize(top))) {
        chosen = top;
        atTop = true;
        adjusted = false;
      } else if (target < Number(normaliseSize(bottom))) {
        chosen = bottom;
        atBottom = true;
        adjusted = false;
      } else {
        chosen = numericSizes.reduce(
          (best, s) =>
            Math.abs(Number(normaliseSize(s)) - target) < Math.abs(Number(normaliseSize(best)) - target)
              ? s
              : best,
          numericSizes[0]
        );
      }
    } else {
      // A numeric ladder: place the estimate by its position on the standard
      // letter ladder rather than inventing a measurement.
      const idx = Math.max(0, Math.min(6, ladderIndex(estimate)));
      const pos = Math.round((idx / 6) * (pool.length - 1));
      chosen = pool[pos];
    }
  }

  // The trousers rule, unchanged: a numeric waist runs tight, so it steps one
  // rung up. A letter size does not get this.
  let stepped = false;
  if (kind === 'bottom' && letterSizes.length === 0 && numericSizes.length > 0) {
    const up = stepUpRung(chosen, numericSizes);
    if (up) {
      chosen = up;
      stepped = true;
    }
  }

  // The preference moves the final size, never the raw estimate: one rung on
  // the item's own ladder, and only when the store's rule landed on a boundary.
  const baseSize = chosen;
  let moved: 'up' | 'down' | null = null;
  if (preferenceDelta !== 0) {
    const idx = pool.indexOf(chosen);
    const next = idx >= 0 ? pool[idx + preferenceDelta] : undefined;
    if (next) {
      chosen = next;
      moved = preferenceDelta > 0 ? 'up' : 'down';
      stepped = false;
    }
  }

  const stockOf = (size: string) => stock[size] ?? 0;
  let inStockSize: string | null = null;
  let outOfStock = false;

  if (ladder.stockKnown) {
    outOfStock = stockOf(chosen) <= 0;
    if (outOfStock) {
      const chosenIdx = pool.indexOf(chosen);
      const candidates = pool
        .filter((s) => stockOf(s) > 0)
        .sort(
          (a, b) =>
            Math.abs(pool.indexOf(a) - chosenIdx) - Math.abs(pool.indexOf(b) - chosenIdx)
        );
      inStockSize = candidates[0] || null;
    }
  }

  return { size: chosen, adjusted, atTop, atBottom, outOfStock, inStockSize, stepped, moved, baseSize };
}

/* ------------------------------------------------------------------ */
/* The whole answer                                                    */
/* ------------------------------------------------------------------ */

export interface AdvisorChartUse {
  supplier: string;
  productCode: string;
  sourceUrl: string;
  /** The supplier's own caveat, in the reader's language. */
  caveat: string;
  /** The row the weight landed on: the measurements behind the answer. */
  row: ChartRow;
}

export interface AdvisorResult {
  kind: AdvisorKind;
  ladder: AdvisorLadder;
  resolution: AdvisorResolution;
  /** The raw letter estimate before it was placed on the ladder. */
  estimate: string;
  /** The line about how the estimate was reached. */
  note: string;
  /**
   * Set only when this item's own supplier chart produced the size. Null means
   * the store's weight rule did, and the panel says so.
   */
  chart: AdvisorChartUse | null;
}

export interface AdvisorInput {
  kind: AdvisorKind;
  heightCm: number;
  weightKg: number;
  footCm: number;
  /** The item's slug: which supplier chart, if any, decides the size. */
  slug?: string | null;
  /** 0 = as close as it goes, 2 = just right, 4 = as roomy as it goes. */
  preference?: number;
  isAr: boolean;
  variants?: ProductVariant[];
  color?: string;
}

export function advise({
  kind,
  heightCm,
  weightKg,
  footCm,
  slug,
  preference = 2,
  isAr,
  variants,
  color,
}: AdvisorInput): AdvisorResult | null {
  const ladder = buildLadder(variants, kind, color);

  let estimate: string | null = null;
  let note = '';
  let edges: Array<{ on: 'measure' | 'height'; side: 'up' | 'down' }> = [];
  let chart: AdvisorChartUse | null = null;

  // The item's own supplier chart decides first. It is the only source here
  // that describes this garment; the store's weight rule is the fallback for
  // the products no supplier chart exists for.
  const supplierChart: SupplierSizeChart | null = kind === 'shoe' ? null : chartForProduct(slug);
  if (supplierChart) {
    if (!weightKg || weightKg <= 0) return null;
    const fromChart = estimateFromChart(supplierChart, weightKg, heightCm, isAr);
    if (!fromChart) return null;
    estimate = fromChart.size;
    note = fromChart.note;
    edges = fromChart.edges;
    chart = {
      supplier: supplierChart.supplier,
      productCode: supplierChart.productCode,
      sourceUrl: supplierChart.sourceUrl,
      caveat: isAr ? supplierChart.caveatAr : supplierChart.caveatEn,
      row: fromChart.row,
    };
  } else if (kind === 'shoe') {
    if (!footCm || footCm <= 0) return null;
    const shoe = estimateShoe(footCm);
    if (!shoe) return null;
    estimate = shoe.size;
    edges = shoe.edges;
    // The catalogue holds no size chart from the supplier for any of the shoe
    // models (135 of them, checked: no chart in the description, no chart page),
    // so the panel says the estimate is ours rather than claiming the supplier's
    // table. If a chart is ever stored per model, this line changes with it.
    note = isAr
      ? 'من طول قدمك على جدول EU. مفيش جدول مقاسات من المورد للموديل ده، فخدها نقطة بداية.'
      : 'From your foot length on the EU table. No supplier size chart is stored for this model, so treat it as a starting point.';
  } else {
    if (!heightCm || !weightKg || heightCm <= 0 || weightKg <= 0) return null;
    const result =
      kind === 'bottom'
        ? estimateBottomSize(heightCm, weightKg, isAr)
        : estimateTopSize(heightCm, weightKg, isAr);
    if (!result) return null;
    estimate = result.size;
    edges = result.edges;
    note = result.note;
  }

  // The preference is allowed exactly one rung, and only where the rule landed
  // on a boundary. In the middle of a band it changes nothing, and the panel
  // says so rather than pretending to a precision we do not have.
  const edge = edges[0] || null;
  let preferenceDelta = 0;
  if (preference >= 3 && edge?.side === 'up') preferenceDelta = 1;
  else if (preference <= 1 && edge?.side === 'down') preferenceDelta = -1;

  const resolution = resolveSize(estimate, ladder, kind, preferenceDelta);
  if (!resolution || !estimate) return null;

  return { kind, ladder, resolution, estimate, note, chart };
}
