/**
 * Size charts behind the product-page size calculator.
 *
 * Nothing here is invented. Both charts are the supplier's own numbers, copied
 * from the copy of products he supplied:
 *
 *  - oversize sets: set-freedom-hoodie-oversize and its three siblings carry
 *    «المقاسات حسب الوزن: L من 50 إلى 70 كجم، XL من 70 إلى 80، XXL من 80 إلى 95،
 *    XXXL من 95 إلى 110، XXXXL من 110 إلى 125».
 *  - tracksuits: tracksuit-adidas-soft-imported carries "Supplier size guide:
 *    M fits 55 to 65 kg, L 65 to 75, XL 75 to 85, 2XL 85 to 90."
 *
 * A product that carries its own table in its copy is read from the copy at
 * runtime (parseChartFromCopy) and beats the defaults; everything else uses the
 * default whose sizes overlap it best, and the UI says it is an estimate.
 */

export interface SizeBand {
  /** Size as the supplier wrote it, normalised (XXXXL -> 4XL). */
  size: string;
  minKg: number;
  maxKg: number;
}

export interface SizeChart {
  id: string;
  bands: SizeBand[];
}

export const SUPPLIER_CHARTS: SizeChart[] = [
  {
    id: 'oversize-sets',
    bands: [
      { size: 'L', minKg: 50, maxKg: 70 },
      { size: 'XL', minKg: 70, maxKg: 80 },
      { size: '2XL', minKg: 80, maxKg: 95 },
      { size: '3XL', minKg: 95, maxKg: 110 },
      { size: '4XL', minKg: 110, maxKg: 125 },
    ],
  },
  {
    id: 'tracksuits',
    bands: [
      { size: 'M', minKg: 55, maxKg: 65 },
      { size: 'L', minKg: 65, maxKg: 75 },
      { size: 'XL', minKg: 75, maxKg: 85 },
      { size: '2XL', minKg: 85, maxKg: 90 },
    ],
  },
];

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

/** True when the label is a clothing letter size we can place on the ladder. */
export function isLetterSize(size: string): boolean {
  return ladderIndex(size) >= 0;
}

/** True when the label is a shoe size in EU numbers. */
export function isNumericSize(size: string): boolean {
  const s = String(size || '').trim();
  return /^\d{2}$/.test(s);
}

/**
 * Reads a weight table out of the product's own copy, Arabic or English.
 * Returns null when the copy carries no table.
 */
export function parseChartFromCopy(...texts: Array<string | null | undefined>): SizeBand[] | null {
  const text = texts.filter(Boolean).join('\n');
  if (!text) return null;

  const bands: SizeBand[] = [];
  const sizePattern = '(X{1,5}L|[SML]|\\dXL)';

  const ar = new RegExp(`${sizePattern}\\s*من\\s*(\\d{2,3})\\s*إلى\\s*(\\d{2,3})`, 'gi');
  let m: RegExpExecArray | null;
  while ((m = ar.exec(text)) !== null) {
    bands.push({ size: normaliseSize(m[1]), minKg: Number(m[2]), maxKg: Number(m[3]) });
  }
  if (bands.length >= 2) return dedupe(bands);

  // English copy usually writes the unit once, at the end of the list:
  // "M fits 55 to 65 kg, L 65 to 75, XL 75 to 85". So the unit is required on
  // the first pass and dropped on the second, only when the text says kg.
  if (/\bkg\b/i.test(text)) {
    const enLoose = new RegExp(`${sizePattern}[^0-9]{0,12}(\\d{2,3})\\s*(?:to|-|–)\\s*(\\d{2,3})`, 'gi');
    while ((m = enLoose.exec(text)) !== null) {
      bands.push({ size: normaliseSize(m[1]), minKg: Number(m[2]), maxKg: Number(m[3]) });
    }
  }
  return bands.length >= 2 ? dedupe(bands) : null;
}

function dedupe(bands: SizeBand[]): SizeBand[] {
  const seen = new Set<string>();
  const out: SizeBand[] = [];
  for (const b of bands) {
    if (seen.has(b.size)) continue;
    seen.add(b.size);
    out.push(b);
  }
  return out;
}

/** The default chart whose sizes overlap this product the most. */
export function pickDefaultChart(sizes: string[]): SizeChart | null {
  const ladder = sizes.map(ladderIndex).filter((i) => i >= 0);
  if (ladder.length === 0) return null;
  let best: { chart: SizeChart; score: number } | null = null;
  for (const chart of SUPPLIER_CHARTS) {
    const score = chart.bands.filter((b) => ladder.includes(ladderIndex(b.size))).length;
    if (!best || score > best.score) best = { chart, score };
  }
  return best && best.score > 0 ? best.chart : null;
}

export type RecommendationKind = 'band' | 'largest' | 'smallest' | 'nearest' | 'outside';

export interface Recommendation {
  kind: RecommendationKind;
  /** The size to show, in the product's own label. */
  size: string | null;
  /** True when the size shown is not exactly the band's size. */
  adjusted: boolean;
  /** Set when the recommended size has no stock; the nearest size that has. */
  outOfStock: boolean;
  inStockSize: string | null;
  /** The chart that produced this, or null when the product's sizes are outside every chart. */
  chartId: string | null;
  /** True when the chart came from the product's own copy. */
  exactChart: boolean;
  /** Height is above the tall line while the weight sits in the lowest band. */
  heightCaution: boolean;
  /** Next size up, when the height caution applies and the product sells it. */
  heightUpgrade: string | null;
}

interface RecommendInput {
  heightCm?: number;
  weightKg: number;
  /** Sizes the product actually sells, in its own labels. */
  sizes: string[];
  /** Total stock per size label. */
  stockBySize: Record<string, number>;
  ownBands?: SizeBand[] | null;
}

/**
 * The whole decision, in one place so it can be reasoned about and tested.
 *
 * Rules he set:
 *  - never recommend a size the product does not sell;
 *  - inside the chart the band decides;
 *  - above the top band, the largest size the product sells, not "out of range";
 *  - below the bottom band, the smallest it sells;
 *  - "outside" only when the product's ladder does not overlap the chart at all.
 */
export function recommendSize(input: RecommendInput): Recommendation {
  const sizes = input.sizes.filter((s) => isLetterSize(s));
  const empty: Recommendation = {
    kind: 'outside',
    size: null,
    adjusted: false,
    outOfStock: false,
    inStockSize: null,
    chartId: null,
    exactChart: false,
    heightCaution: false,
    heightUpgrade: null,
  };
  if (sizes.length === 0) return empty;

  const ownBands = input.ownBands && input.ownBands.length >= 2 ? input.ownBands : null;
  const chart: SizeChart | null = ownBands ? { id: 'product', bands: ownBands } : pickDefaultChart(sizes);
  if (!chart) return empty;

  const byLadder = [...sizes].sort((a, b) => ladderIndex(a) - ladderIndex(b));
  const smallest = byLadder[0];
  const largest = byLadder[byLadder.length - 1];
  const weight = input.weightKg;

  const overlaps = chart.bands.some((b) => sizes.some((s) => ladderIndex(s) === ladderIndex(b.size)));
  if (!overlaps) return { ...empty, chartId: chart.id, exactChart: Boolean(ownBands) };

  let kind: RecommendationKind = 'band';
  let chosen: string;
  let adjusted = false;

  const topBand = chart.bands[chart.bands.length - 1];
  const bottomBand = chart.bands[0];

  if (weight > topBand.maxKg) {
    kind = 'largest';
    chosen = largest;
  } else if (weight < bottomBand.minKg) {
    kind = 'smallest';
    chosen = smallest;
  } else {
    const band = chart.bands.find((b) => weight >= b.minKg && weight <= b.maxKg) || topBand;
    const exact = sizes.find((s) => ladderIndex(s) === ladderIndex(band.size));
    if (exact) {
      chosen = exact;
    } else {
      // The band's size is not sold here: take the closest size the product does sell.
      kind = 'nearest';
      adjusted = true;
      const target = ladderIndex(band.size);
      chosen = byLadder.reduce((best, s) =>
        Math.abs(ladderIndex(s) - target) < Math.abs(ladderIndex(best) - target) ? s : best
      , byLadder[0]);
    }
  }

  const stock = input.stockBySize[chosen] ?? 0;
  let inStockSize: string | null = null;
  if (stock <= 0) {
    const chosenIdx = ladderIndex(chosen);
    const candidates = byLadder
      .filter((s) => (input.stockBySize[s] ?? 0) > 0)
      .sort((a, b) => Math.abs(ladderIndex(a) - chosenIdx) - Math.abs(ladderIndex(b) - chosenIdx));
    inStockSize = candidates[0] || null;
  }

  // Height cannot pick a band - the supplier charts are weight only - so it is
  // used as a caution: tall and light means the next size up usually fits.
  let heightCaution = false;
  let heightUpgrade: string | null = null;
  if (input.heightCm && input.heightCm >= 185 && kind === 'band' && !adjusted) {
    const band = chart.bands.find((b) => weight >= b.minKg && weight <= b.maxKg);
    if (band && band.minKg === bottomBand.minKg) {
      heightCaution = true;
      const idx = ladderIndex(chosen);
      const up = byLadder.find((s) => ladderIndex(s) > idx);
      heightUpgrade = up || null;
    }
  }

  return {
    kind,
    size: chosen,
    adjusted,
    outOfStock: stock <= 0,
    inStockSize,
    chartId: chart.id,
    exactChart: Boolean(ownBands),
    heightCaution,
    heightUpgrade,
  };
}

/** EU shoe size from foot length in cm, the same table the size page uses. */
export function shoeSizeFromFoot(footCm: number): string | null {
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
  return null;
}
