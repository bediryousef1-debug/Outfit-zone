/**
 * The supplier size charts the store actually has, and the rule that reads one.
 *
 * Every number in this file was read off the supplier's own product page in the
 * owner's signed-in marketer account, and each chart carries the page it came
 * from. Nothing here is interpolated, averaged or filled in: a row that the
 * supplier did not publish does not exist, and a column the supplier did not
 * publish stays undefined.
 *
 * Why per product and not one table for the shop: the charts are per product and
 * they do not agree on what a row contains. Two Target hoodies in the live
 * catalogue have no chart at all, one publishes chest width, length and a weight
 * range, and another publishes those plus a suitable height range. A single
 * store-wide table would have to invent the missing columns, which is exactly
 * what a wrong size costs the owner in a returned order.
 *
 * Products without a chart here keep the store's own weight rule in
 * `src/utils/sizeEstimate.ts`, and the advisor says which of the two it used.
 */

import { EstimateEdge } from '../utils/sizeEstimate';

export interface ChartRow {
  size: string;
  /** عرض الصدر, flat, in cm, as the supplier publishes it. */
  chestCm?: number;
  /** الطول, in cm. */
  lengthCm?: number;
  /** The supplier's "مناسب تقريبًا" weight range, in kg. [min, max). */
  weightMinKg?: number;
  weightMaxKg?: number;
  /** Only on charts that publish one. Used to break a tie, never to decide. */
  heightMinCm?: number;
  heightMaxCm?: number;
}

export interface SupplierSizeChart {
  supplier: string;
  /** The supplier's own product code, so the page can be found again. */
  productCode: string;
  sourceUrl: string;
  /** The day the numbers were read off that page. */
  readOn: string;
  caveatAr: string;
  caveatEn: string;
  /** Ascending by size. */
  rows: ChartRow[];
}

/**
 * Keyed by the store's product slug. A product with no entry here runs the
 * store's own weight rule instead.
 */
export const SUPPLIER_CHARTS: Record<string, SupplierSizeChart> = {
  'hoodie-milton-cotton-plain': {
    supplier: 'Target Affiliate',
    productCode: 'PRD-8960',
    sourceUrl: 'https://targetaffilliate.com/affiliate/products/99',
    readOn: '2026-12-25',
    caveatAr: 'الأوزان استرشادية، والأفضل الاعتماد على عرض الصدر والطول.',
    caveatEn: 'The weights are indicative; chest width and length are the better guide.',
    rows: [
      { size: 'M', chestCm: 60, lengthCm: 70, weightMinKg: 50, weightMaxKg: 65 },
      { size: 'L', chestCm: 62, lengthCm: 72, weightMinKg: 65, weightMaxKg: 75 },
      { size: 'XL', chestCm: 64, lengthCm: 74, weightMinKg: 75, weightMaxKg: 85 },
      { size: '2XL', chestCm: 66, lengthCm: 76, weightMinKg: 85, weightMaxKg: 105 },
    ],
  },
  'hoodie-mens-full-zip-charcoal': {
    supplier: 'Target Affiliate',
    productCode: 'PRD-6372',
    sourceUrl: 'https://targetaffilliate.com/affiliate/products/298',
    readOn: '2026-12-25',
    caveatAr: 'القياسات بالسنتيمتر بهامش ±2 سم. لو وزنك بين مقاسين وخايف يطلع ضيّق، خد الأكبر.',
    caveatEn: 'Measurements in cm with a tolerance of ±2 cm. Between two sizes, take the larger one.',
    rows: [
      { size: 'S', chestCm: 63, lengthCm: 61, weightMinKg: 50, weightMaxKg: 65, heightMinCm: 163, heightMaxCm: 173 },
      { size: 'M', chestCm: 66, lengthCm: 64, weightMinKg: 65, weightMaxKg: 80, heightMinCm: 173, heightMaxCm: 182 },
      { size: 'L', chestCm: 69, lengthCm: 67, weightMinKg: 80, weightMaxKg: 95, heightMinCm: 180, heightMaxCm: 188 },
      { size: 'XL', chestCm: 71, lengthCm: 70, weightMinKg: 95, weightMaxKg: 110, heightMinCm: 185, heightMaxCm: 196 },
    ],
  },
};

export function chartForProduct(slug?: string | null): SupplierSizeChart | null {
  if (!slug) return null;
  return SUPPLIER_CHARTS[slug] || null;
}

export interface ChartEstimate {
  size: string;
  note: string;
  edges: EstimateEdge[];
  row: ChartRow;
  /** The weight sat above the top band the chart publishes. */
  aboveChart: boolean;
  /** The weight sat below the bottom band the chart publishes. */
  belowChart: boolean;
  /** The weight landed exactly on a boundary and two rows claimed it. */
  onBoundary: boolean;
}

/** How close to a band limit counts as sitting on the edge of it. */
const EDGE_KG = 2;

/**
 * The size the supplier's chart gives for this weight.
 *
 * Weight is the only thing that decides. Height is used in exactly one place:
 * when a weight lands on the boundary between two rows of a chart that also
 * publishes height ranges, the row whose height range holds the customer wins.
 * On a chart with no height column, height changes nothing at all - which is the
 * point of running on the chart rather than on a height nudge.
 */
export function estimateFromChart(
  chart: SupplierSizeChart,
  weightKg: number,
  heightCm: number,
  isAr: boolean
): ChartEstimate | null {
  const rows = chart.rows.filter(
    (row) => typeof row.weightMinKg === 'number' && typeof row.weightMaxKg === 'number'
  );
  if (rows.length === 0) return null;

  const inBand = rows.filter(
    (row) => weightKg >= (row.weightMinKg as number) && weightKg < (row.weightMaxKg as number)
  );

  let row: ChartRow;
  let aboveChart = false;
  let belowChart = false;
  let onBoundary = false;

  if (inBand.length === 1) {
    row = inBand[0];
  } else if (inBand.length > 1) {
    // Exactly on a boundary: two rows claim the weight. Height breaks the tie
    // when the chart publishes it; otherwise the larger size wins, which is the
    // supplier's own advice for a customer sitting between two sizes.
    onBoundary = true;
    const byHeight = inBand.filter(
      (candidate) =>
        typeof candidate.heightMinCm === 'number' &&
        typeof candidate.heightMaxCm === 'number' &&
        heightCm >= candidate.heightMinCm &&
        heightCm <= candidate.heightMaxCm
    );
    row = byHeight.length === 1 ? byHeight[0] : inBand[inBand.length - 1];
  } else if (weightKg < (rows[0].weightMinKg as number)) {
    row = rows[0];
    belowChart = true;
  } else {
    row = rows[rows.length - 1];
    aboveChart = true;
  }

  const edges: EstimateEdge[] = [];
  if (!aboveChart && !belowChart) {
    const min = row.weightMinKg as number;
    const max = row.weightMaxKg as number;
    if (max - weightKg <= EDGE_KG) edges.push({ on: 'measure', side: 'up' });
    else if (weightKg - min <= EDGE_KG) edges.push({ on: 'measure', side: 'down' });
  }

  const measurements = [
    row.chestCm ? (isAr ? `عرض الصدر ${row.chestCm} سم` : `chest ${row.chestCm} cm`) : null,
    row.lengthCm ? (isAr ? `الطول ${row.lengthCm} سم` : `length ${row.lengthCm} cm`) : null,
    row.heightMinCm && row.heightMaxCm
      ? isAr
        ? `مناسب لطول ${row.heightMinCm}–${row.heightMaxCm} سم`
        : `for a height of ${row.heightMinCm}–${row.heightMaxCm} cm`
      : null,
  ].filter(Boolean);

  const band = isAr
    ? `${row.weightMinKg}–${row.weightMaxKg} كجم`
    : `${row.weightMinKg}–${row.weightMaxKg} kg`;

  let note: string;
  if (aboveChart) {
    note = isAr
      ? `وزنك فوق أعلى مدى في جدول مقاسات المورد (${row.weightMaxKg} كجم)، فده أكبر مقاس عنده: ${measurements.join('، ')}.`
      : `Your weight is above the top of the supplier's chart (${row.weightMaxKg} kg), so this is the largest size it gives: ${measurements.join(', ')}.`;
  } else if (belowChart) {
    note = isAr
      ? `وزنك تحت أول مدى في جدول مقاسات المورد (${row.weightMinKg} كجم)، فده أصغر مقاس عنده: ${measurements.join('، ')}.`
      : `Your weight is below the bottom of the supplier's chart (${row.weightMinKg} kg), so this is the smallest size it gives: ${measurements.join(', ')}.`;
  } else {
    note = isAr
      ? `جدول مقاسات المورد للموديل ده: وزنك جوه مدى ${row.size} (${band})، و${measurements.join('، ')}.`
      : `The supplier's chart for this item puts your weight in ${row.size} (${band}), and ${measurements.join(', ')}.`;
  }

  return { size: row.size, note, edges, row, aboveChart, belowChart, onBoundary };
}
