import React, { useMemo, useState } from 'react';
import { Check, Minus, Plus, Weight, X } from 'lucide-react';
import { ProductVariant } from '../../types';
import { useLanguage } from '../../context/LanguageContext';
import { useTheme } from '../../context/ThemeContext';
import {
  AdvisorKind,
  advise,
  cmToFeetInches,
  formatFoot,
  formatHeight,
  formatWeight,
  feetInchesToCm,
  kgToLb,
  lbToKg,
} from '../../utils/sizeAdvisor';

/**
 * Size labels are Latin letters (L, XL) dropped into Arabic sentences. Without
 * isolation the bidi algorithm reorders two of them around the "و" between
 * them and the sentence reads "XL ... XL" when it means "L ... XL". U+2066 and
 * U+2069 keep each token atomic and in its own slot, in both languages.
 */
const iso = (token: string) => `\u2066${token}\u2069`;

const clamp01 = (value: number) => Math.max(0, Math.min(1, value));
const round1 = (value: number) => Math.round(value * 10) / 10;

/**
 * The little figure that shows the body the customer is describing.
 *
 * It is one small SVG whose handful of coordinates are worked out from the two
 * sliders: taller and shorter with the height, wider and narrower with the
 * weight. No canvas, no animation loop, no layout change - dragging a slider
 * rewrites about ten attributes inside a 60x120 viewBox, which a mid-range
 * phone does without dropping a frame.
 */
const BodyFigure: React.FC<{ heightCm: number; weightKg: number; className?: string }> = ({
  heightCm,
  weightKg,
  className,
}) => {
  const h = clamp01((heightCm - 140) / 70);
  const w = clamp01((weightKg - 35) / 145);

  const cx = 30;
  const feetY = 116;
  const figureH = 72 + 40 * h;
  const headR = 5 + 1.4 * w;
  const shoulder = 10 + 13 * w;
  const hip = 7 + 9 * w;
  const waist = hip * 0.9;

  const topY = feetY - figureH;
  const headCy = round1(topY + headR + 1);
  const neckY = round1(headCy + headR + 2);
  const shoulderY = round1(neckY + 5);
  const hipY = round1(feetY - figureH * 0.45);
  const waistY = round1((shoulderY + hipY) / 2);
  const armEndY = round1(hipY - 2);

  return (
    <svg viewBox="0 0 60 120" className={className} aria-hidden="true" focusable="false">
      <g fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round">
        <circle cx={cx} cy={headCy} r={round1(headR)} />
        <path d={`M ${cx} ${neckY} L ${cx} ${shoulderY}`} />
        <path
          d={`M ${round1(cx - shoulder)} ${shoulderY} L ${round1(cx - waist)} ${waistY} L ${round1(cx - hip)} ${hipY} L ${round1(cx + hip)} ${hipY} L ${round1(cx + waist)} ${waistY} L ${round1(cx + shoulder)} ${shoulderY}`}
        />
        <path d={`M ${round1(cx - shoulder)} ${shoulderY} L ${round1(cx - shoulder - 3)} ${armEndY}`} />
        <path d={`M ${round1(cx + shoulder)} ${shoulderY} L ${round1(cx + shoulder + 3)} ${armEndY}`} />
        <path d={`M ${round1(cx - hip * 0.55)} ${hipY} L ${round1(cx - hip * 0.6)} ${feetY}`} />
        <path d={`M ${round1(cx + hip * 0.55)} ${hipY} L ${round1(cx + hip * 0.6)} ${feetY}`} />
      </g>
    </svg>
  );
};

/**
 * The shoe that grows with the foot slider.
 *
 * Same drawing language as the figure above it: one small SVG, currentColor, a
 * 2.4 stroke, round caps, no animation loop. It scales off the foot-length
 * slider (20-33 cm), the only measurement that decides a shoe size, so the
 * drawing and the number move together the way the body figure does with the
 * height and weight sliders. The geometry is a side profile: sole with a seam,
 * heel counter, laced instep, rounded toe box.
 */
const ShoeFigure: React.FC<{ footCm: number; className?: string }> = ({ footCm, className }) => {
  const t = clamp01((footCm - 20) / 16);
  const cx = 30;
  const baseY = 84;
  const len = 34 + 22 * t;
  const bodyH = 15 + 10 * t;
  const heelX = cx - len / 2;
  const toeX = cx + len / 2;
  const soleY = baseY - (4 + 1.2 * t);
  const collarY = soleY - bodyH;
  const vampX = heelX + len * 0.5;
  const toeTopY = soleY - 0.42 * bodyH;
  // Keep the drawing in the middle of the box whatever its size, so the chip
  // does not look bottom-heavy at 20 cm and top-heavy at 33.
  const offsetY = round1(60 - (collarY + baseY) / 2);

  // Lace ticks run across the instep, square to it.
  const ax = vampX + 2;
  const ay = collarY + 4;
  const instepDx = toeX - ax;
  const instepDy = toeTopY - ay;
  const seg = Math.hypot(instepDx, instepDy) || 1;
  const nx = -instepDy / seg;
  const ny = instepDx / seg;
  const laces = [0.28, 0.46, 0.64].map((f) => {
    const mx = ax + instepDx * f;
    const my = ay + instepDy * f;
    return `M ${round1(mx - nx * 3)} ${round1(my - ny * 3)} L ${round1(mx + nx * 3)} ${round1(my + ny * 3)}`;
  });

  const outline = [
    `M ${round1(heelX + 2)} ${round1(collarY + 1)}`,
    `Q ${round1(heelX - 0.5)} ${round1((collarY + baseY) / 2)} ${round1(heelX + 1)} ${round1(baseY - 4)}`,
    `Q ${round1(heelX + 1)} ${baseY} ${round1(heelX + 5)} ${baseY}`,
    `L ${round1(toeX - 8)} ${baseY}`,
    `Q ${round1(toeX)} ${baseY} ${round1(toeX)} ${round1(baseY - 6)}`,
    `L ${round1(toeX)} ${round1(toeTopY)}`,
    `Q ${round1(toeX - len * 0.16)} ${round1(toeTopY - 2)} ${round1(vampX + 2)} ${round1(collarY + 4)}`,
    `Q ${round1(heelX + len * 0.44)} ${round1(collarY + 8)} ${round1(heelX + len * 0.28)} ${round1(collarY + 3)}`,
    `Q ${round1(heelX + 5)} ${round1(collarY - 1)} ${round1(heelX + 2)} ${round1(collarY + 1)} Z`,
  ].join(' ');

  const seam = `M ${round1(heelX + 3)} ${round1(baseY - 4)} Q ${cx} ${round1(baseY - 5.5)} ${round1(toeX - 3)} ${round1(baseY - 5)}`;

  return (
    <svg viewBox="0 0 60 120" className={className} aria-hidden="true" focusable="false">
      <g
        transform={`translate(0 ${offsetY})`}
        fill="none"
        stroke="currentColor"
        strokeWidth="2.4"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <path d={outline} />
        <path d={seam} />
        {laces.map((d) => (
          <path key={d} d={d} />
        ))}
      </g>
    </svg>
  );
};

export interface SizeAdvisorProduct {
  name: string;
  /** The item's slug: it is what picks the item's own supplier size chart. */
  slug?: string;
  imageUrl?: string;
  priceLabel?: string;
}

interface SizeAdvisorProps {
  /** 'sheet' fills the bottom-sheet panel; 'inline' is the size page's own block. */
  variant?: 'sheet' | 'inline';
  /** The item's variants. Omitted on the size page, which has no item in hand. */
  variants?: ProductVariant[];
  /** Which questions to ask. One on a product page, all three on the size page. */
  kinds?: AdvisorKind[];
  /** The colour the customer has already picked, so stock is that colour's stock. */
  color?: string;
  product?: SizeAdvisorProduct;
  onSelectSize?: (size: string) => void;
  /** Sets the size on the page and puts it in the bag in one go. */
  onAddToBag?: (size: string) => void;
  onBrowse?: () => void;
  onClose?: () => void;
}

/**
 * The size advisor.
 *
 * Two steps: the measurements, then the size and why. It is the product page's
 * sheet and the size page's block at the same time - same component, same
 * engine (src/utils/sizeAdvisor.ts), so the two can never disagree.
 *
 * What it does not do: tick "chest fits", "waist fits". The store holds no
 * per-garment measurement table, and a green tick we cannot stand behind is
 * worse for the customer than an honest guide. The breakdown lists the answers
 * the customer gave, the store's own rule, and the stock - nothing invented.
 */
const COPY = {
  ar: {
    step1: 'الخطوة 1 من 2 · القياسات',
    step2: 'الخطوة 2 من 2 · النتيجة',
    title1: 'خلينا نطلع مقاسك',
    sub1: 'قياسين، حوالي عشر ثواني.',
    height: 'الطول',
    weight: 'الوزن',
    foot: 'طول القدم',
    cm: 'سم',
    ftin: 'قدم/بوصة',
    kg: 'كجم',
    lb: 'باوند',
    inch: 'بوصة',
    live: 'التقدير المبدئي',
    liveSub: 'بيتحدد أكتر في الخطوة الجاية',
    liveHint: 'حرّك السلايدر على قياسك الحقيقي.',
    cont: 'كمّل',
    privacy: 'إجاباتك بتفضل على جهازك، مش بتتبعت لأي مكان.',
    back: 'عدّل القياسات',
    kicker2: 'مقاسك المقترح',
    bestFit: 'الأنسب',
    rowHeight: 'طولك',
    rowWeight: 'وزنك',
    rowFoot: 'طول قدمك',
    rowRule: 'طريقة التقدير',
    rowStock: 'المقاس في المخزن',
    inStock: 'متوفر',
    oos: 'مش متوفر دلوقتي',
    closest: 'أقرب مقاس متوفر',
    scale: 'المقاسات اللي بنبيعها في الموديل ده',
    preference: 'الميل',
    prefSnug: 'ضيّق',
    prefIdeal: 'مظبوط',
    prefRoomy: 'واسع',
    prefWords: ['ضيّق', 'ضيّق شوية', 'مظبوط', 'واسع شوية', 'واسع'],
    prefIdle: 'مقاسك واقع في نص المدى بتاع المقاس ده، فالميل مش بيغيّره.',
    prefTradeoff: (closer: string, roomier: string) =>
      `بين ${iso(closer)} و${iso(roomier)}: ${iso(closer)} أقرب للجسم و${iso(roomier)} أوسع.`,
    prefChosen: (dir: 'up' | 'down', size: string) =>
      dir === 'up' ? `انت اخترت أوسع، فالمقاس ${iso(size)}.` : `انت اخترت أضيق، فالمقاس ${iso(size)}.`,
    guide: 'ده دليل مبني على طولك ووزنك وجدول مقاسات المتجر، مش ضمان. راجع جدول المقاسات في صفحة المنتج قبل الطلب، والاستبدال متاح لو المقاس مش مظبوط.',
    addToBag: (s: string) => `ضيف مقاس ${iso(s)} للسلة`,
    pick: (s: string) => `اختر مقاس ${iso(s)}`,
    pickOnPage: (s: string) => `اختر ${iso(s)} في الصفحة`,
    browse: 'تصفح الموديلات',
    unavailable: 'المقاس ده مش متوفر دلوقتي',
    largest: 'ده أكبر مقاس بنبيعه في الموديل ده.',
    smallest: 'ده أصغر مقاس بنبيعه في الموديل ده.',
    nearest: (a: string, b: string) => `المقاس ${iso(a)} مش موجود في الموديل ده، فأقرب مقاس بنبيعه هو ${iso(b)}.`,
    oosWhy: (a: string, b: string) => `المقاس ${iso(a)} مش متوفر دلوقتي، وأقرب مقاس متوفر هو ${iso(b)}.`,
    oosNone: (a: string) => `المقاس ${iso(a)} مش متوفر دلوقتي.`,
    fits: (s: string) => `${iso(s)} هو الأنسب لقصّة الموديل ده على طولك ووزنك.`,
    chartWhy: (s: string) => `${iso(s)} هو المقاس اللي جدول مقاسات المورد بيحدده لوزنك.`,
    chartGuide:
      'ده جدول مقاسات المورد للموديل ده، مش تقدير من عندنا. القياسات بالسنتيمتر، وراجع جدول المقاسات في صفحة المنتج قبل الطلب.',
    trousers: 'بنزوّد مقاس واحد على مقاس الوسط عشان البنطلون ميجيش ضيّق.',
    top: 'تيشيرتات وهوديز',
    bottom: 'بناطيل',
    shoe: 'كوتشيات',
  },
  en: {
    step1: 'Step 1 of 2 · Measurements',
    step2: 'Step 2 of 2 · Result',
    title1: "Let's find your fit",
    sub1: 'Two measurements, about ten seconds.',
    height: 'Height',
    weight: 'Weight',
    foot: 'Foot length',
    cm: 'CM',
    ftin: 'FT/IN',
    kg: 'KG',
    lb: 'LB',
    inch: 'IN',
    live: 'Live estimate',
    liveSub: 'Refines in the next step',
    liveHint: 'Drag the slider to your real measurement.',
    cont: 'Continue',
    privacy: 'Your answers stay on this device. Nothing is sent anywhere.',
    back: 'Edit details',
    kicker2: 'Your recommendation',
    bestFit: 'Best fit',
    rowHeight: 'Your height',
    rowWeight: 'Your weight',
    rowFoot: 'Your foot length',
    rowRule: 'How the store sizes it',
    rowStock: 'Your size in stock',
    inStock: 'In stock',
    oos: 'Out of stock right now',
    closest: 'Closest size in stock',
    scale: 'Every size this item is sold in',
    preference: 'Fit preference',
    prefSnug: 'Snug',
    prefIdeal: 'Just right',
    prefRoomy: 'Roomy',
    prefWords: ['Snug', 'A bit snug', 'Just right', 'A bit roomy', 'Roomy'],
    prefIdle: 'Your measurements sit in the middle of this size band, so the preference does not move it.',
    prefTradeoff: (closer: string, roomier: string) =>
      `Between ${closer} and ${roomier}: ${closer} sits closer, ${roomier} gives more ease.`,
    prefChosen: (dir: 'up' | 'down', size: string) =>
      dir === 'up' ? `You asked for roomier, so it is ${size}.` : `You asked for closer, so it is ${size}.`,
    guide: "This is a guide built from your height, your weight and the store's size chart, not a guarantee. Check the size chart on the product page before ordering; if the size is not right, message us on WhatsApp.",
    addToBag: (s: string) => `Add size ${s} to bag`,
    pick: (s: string) => `Choose size ${s}`,
    pickOnPage: (s: string) => `Select ${s} on the page`,
    browse: 'Browse the pieces',
    unavailable: 'That size is out of stock right now',
    largest: 'This is the largest size this item comes in.',
    smallest: 'This is the smallest size this item comes in.',
    nearest: (a: string, b: string) => `This item does not come in ${a}, so the closest size it sells is ${b}.`,
    oosWhy: (a: string, b: string) => `Size ${a} is out of stock right now, and the closest size in stock is ${b}.`,
    oosNone: (a: string) => `Size ${a} is out of stock right now.`,
    fits: (s: string) => `${s} is the best fit for the way this piece is cut, on your height and weight.`,
    chartWhy: (s: string) => `${s} is the size this item's supplier chart gives for your weight.`,
    chartGuide:
      "This is the supplier's own chart for this item, not an estimate of ours. Measurements are in cm; check the product page before ordering.",
    trousers: 'Trouser sizes are stepped up one, so they do not come out tight.',
    top: 'Tops',
    bottom: 'Trousers',
    shoe: 'Sneakers',
  },
};

export const SizeAdvisor: React.FC<SizeAdvisorProps> = ({
  variant = 'sheet',
  variants,
  kinds,
  color,
  product,
  onSelectSize,
  onAddToBag,
  onBrowse,
  onClose,
}) => {
  const { isDark } = useTheme();
  const { language } = useLanguage();
  const isAr = language === 'ar';
  const copy = COPY[isAr ? 'ar' : 'en'];

  const kindOptions: AdvisorKind[] = kinds && kinds.length > 0 ? kinds : ['top'];
  const [kind, setKind] = useState<AdvisorKind>(kindOptions[0]);
  const [step, setStep] = useState<1 | 2>(1);

  const [heightCm, setHeightCm] = useState(175);
  const [weightKg, setWeightKg] = useState(75);
  const [footCm, setFootCm] = useState(26);
  const [heightUnit, setHeightUnit] = useState<'cm' | 'ftin'>('cm');
  const [weightUnit, setWeightUnit] = useState<'kg' | 'lb'>('kg');
  const [footUnit, setFootUnit] = useState<'cm' | 'in'>('cm');
  const [touched, setTouched] = useState(false);
  // 0 snug ... 2 just right ... 4 roomy. The middle is the store's own answer.
  const [preference, setPreference] = useState(2);

  const advisor = useMemo(
    () =>
      advise({
        kind,
        heightCm,
        weightKg,
        footCm,
        slug: product?.slug,
        preference,
        isAr,
        variants,
        color,
      }),
    [kind, heightCm, weightKg, footCm, product?.slug, preference, isAr, variants, color]
  );

  const ink = isDark ? 'bg-[#f5f2eb] text-[#0d0d10]' : 'bg-[#0d0d10] text-white';
  const field = isDark ? 'border-white/12 bg-white/[0.04]' : 'border-black/10 bg-[#faf9f7]';
  const line = isDark ? 'border-white/10' : 'border-black/10';
  const muted = isDark ? 'text-neutral-400' : 'text-neutral-500';
  const chip = isDark ? 'bg-white/[0.06] text-neutral-200' : 'bg-white text-[#0d0d10] shadow-xs';
  // In the sheet the actions ride the bottom of the scroll container, so the
  // customer never has to hunt for the button after reading the panel.
  const actions = variant === 'sheet'
    ? `sticky bottom-0 -mx-5 px-5 pt-3 pb-1 ${isDark ? 'bg-[#101014]' : 'bg-white'}`
    : '';

  const resolution = advisor?.resolution || null;
  const target =
    resolution && resolution.outOfStock && resolution.inStockSize
      ? resolution.inStockSize
      : resolution?.size || '';

  const why = (() => {
    if (!resolution) return '';
    const lines: string[] = [];
    if (resolution.moved) {
      const closer = resolution.moved === 'up' ? resolution.baseSize : resolution.size;
      const roomier = resolution.moved === 'up' ? resolution.size : resolution.baseSize;
      lines.push(copy.prefTradeoff(closer, roomier), copy.prefChosen(resolution.moved, resolution.size));
    } else if (resolution.outOfStock) {
      lines.push(
        resolution.inStockSize ? copy.oosWhy(resolution.size, target) : copy.oosNone(resolution.size)
      );
    } else if (resolution.atTop) lines.push(copy.largest);
    else if (resolution.atBottom) lines.push(copy.smallest);
    else if (resolution.adjusted && advisor) lines.push(copy.nearest(advisor.estimate, target));
    else lines.push(advisor?.chart ? copy.chartWhy(target) : copy.fits(target));
    if (resolution.stepped) lines.push(copy.trousers);
    return lines.join(' ');
  })();

  const control = (opts: {
    label: string;
    icon: React.ReactNode;
    /** Overrides the icon's box: the live figure needs height, an icon does not. */
    iconBox?: string;
    display: string;
    units: Array<{ key: string; label: string }>;
    activeUnit: string;
    onUnit: (key: string) => void;
    value: number;
    min: number;
    max: number;
    step: number;
    onChange: (value: number) => void;
    aria: string;
  }) => (
    <div className="mt-5">
      <div className="flex items-center justify-between gap-2">
        <span className={`text-[10px] font-bold uppercase tracking-[0.16em] ${muted}`}>{opts.label}</span>
        <div className={`flex rounded-full border p-0.5 ${line}`}>
          {opts.units.map((unit) => {
            const active = unit.key === opts.activeUnit;
            return (
              <button
                key={unit.key}
                type="button"
                onClick={() => opts.onUnit(unit.key)}
                aria-pressed={active}
                className={`px-2.5 py-1 rounded-full text-[10px] font-bold transition-colors cursor-pointer ${
                  active ? (isDark ? 'bg-[#f5f2eb] text-[#0d0d10]' : 'bg-[#0d0d10] text-white') : muted
                }`}
              >
                {unit.label}
              </button>
            );
          })}
        </div>
      </div>

      <div className="mt-2.5 flex items-center gap-3">
        <span
          className={`${opts.iconBox || 'w-10 h-10 rounded-full'} grid place-items-center shrink-0 ${chip}`}
        >
          {opts.icon}
        </span>
        <span dir="ltr" className="text-[26px] font-black leading-none tabular-nums">
          {opts.display}
        </span>
      </div>

      <div className="mt-3 flex items-center gap-2">
        <button
          type="button"
          aria-label={`${opts.aria} -`}
          onClick={() => opts.onChange(opts.value - opts.step)}
          className={`w-9 h-9 rounded-full grid place-items-center shrink-0 cursor-pointer ${chip}`}
        >
          <Minus className="w-4 h-4" />
        </button>
        <input
          type="range"
          aria-label={opts.aria}
          aria-valuetext={opts.display}
          min={opts.min}
          max={opts.max}
          step={opts.step}
          value={opts.value}
          onChange={(e) => opts.onChange(Number(e.target.value))}
          className="oz-range flex-1"
        />
        <button
          type="button"
          aria-label={`${opts.aria} +`}
          onClick={() => opts.onChange(opts.value + opts.step)}
          className={`w-9 h-9 rounded-full grid place-items-center shrink-0 cursor-pointer ${chip}`}
        >
          <Plus className="w-4 h-4" />
        </button>
      </div>
    </div>
  );

  const heightSlider = () => {
    const isFeet = heightUnit === 'ftin';
    const inches = Math.round(heightCm / 2.54);
    return control({
      label: copy.height,
      icon: <BodyFigure heightCm={heightCm} weightKg={weightKg} className="w-9 h-[72px]" />,
      iconBox: 'w-12 h-20 rounded-2xl py-1',
      display: isFeet ? formatHeight(heightCm, 'ftin') : `${Math.round(heightCm)} ${copy.cm}`,
      units: [
        { key: 'cm', label: copy.cm },
        { key: 'ftin', label: copy.ftin },
      ],
      activeUnit: heightUnit,
      onUnit: (key) => setHeightUnit(key as 'cm' | 'ftin'),
      value: isFeet ? inches : Math.round(heightCm),
      min: isFeet ? 55 : 140,
      max: isFeet ? 83 : 210,
      step: 1,
      onChange: (value) => {
        setTouched(true);
        setHeightCm(isFeet ? Math.round(value * 2.54) : value);
      },
      aria: copy.height,
    });
  };

  const weightSlider = () => {
    const isLb = weightUnit === 'lb';
    return control({
      label: copy.weight,
      icon: <Weight className="w-5 h-5" />,
      display: isLb ? formatWeight(weightKg, 'lb') : `${Math.round(weightKg)} ${copy.kg}`,
      units: [
        { key: 'kg', label: copy.kg },
        { key: 'lb', label: copy.lb },
      ],
      activeUnit: weightUnit,
      onUnit: (key) => setWeightUnit(key as 'kg' | 'lb'),
      value: isLb ? kgToLb(weightKg) : Math.round(weightKg),
      min: isLb ? 77 : 35,
      max: isLb ? 400 : 180,
      step: 1,
      onChange: (value) => {
        setTouched(true);
        setWeightKg(isLb ? lbToKg(value) : value);
      },
      aria: copy.weight,
    });
  };

  const footSlider = () => {
    const isIn = footUnit === 'in';
    return control({
      label: copy.foot,
      icon: <ShoeFigure footCm={footCm} className="w-9 h-[72px]" />,
      iconBox: 'w-12 h-20 rounded-2xl py-1',
      display: formatFoot(footCm, isIn ? 'in' : 'cm'),
      units: [
        { key: 'cm', label: copy.cm },
        { key: 'in', label: copy.inch },
      ],
      activeUnit: footUnit,
      onUnit: (key) => setFootUnit(key as 'cm' | 'in'),
      value: isIn ? Number((footCm / 2.54).toFixed(1)) : Number(footCm.toFixed(1)),
      min: isIn ? 7.9 : 20,
      max: isIn ? 14.2 : 36,
      step: 0.1,
      onChange: (value) => {
        setTouched(true);
        setFootCm(isIn ? Number((value * 2.54).toFixed(1)) : Number(value.toFixed(1)));
      },
      aria: copy.foot,
    });
  };

  const kicker = step === 1 ? copy.step1 : copy.step2;

  return (
    <div
      dir={isAr ? 'rtl' : 'ltr'}
      className={variant === 'inline' ? 'oz-surface-stone p-5 sm:p-7' : ''}
    >
      {product && (
        <div className={`flex items-center gap-3 rounded-2xl border p-2.5 ${line} ${field}`}>
          {product.imageUrl && (
            <img
              src={product.imageUrl}
              alt=""
              // object-contain, not cover: on a product whose photo is the
              // supplier's collage, a centre crop lands between the panels and
              // shows a sliver of two shoes. Contained, the whole photo reads.
              className="w-11 h-11 rounded-xl object-contain shrink-0 bg-black/5"
              loading="lazy"
            />
          )}
          <div className="min-w-0">
            <p className="text-[12px] font-bold truncate">{product.name}</p>
            {product.priceLabel && (
              <p className={`text-[11px] mt-0.5 ${muted}`}>{product.priceLabel}</p>
            )}
          </div>
        </div>
      )}

      <div className="mt-4 flex items-start justify-between gap-3">
        <div>
          <p className={`text-[10px] font-bold uppercase tracking-[0.16em] ${muted}`}>{kicker}</p>
          <h2 className="text-lg sm:text-xl font-black mt-1 leading-tight">
            {step === 1 ? copy.title1 : copy.kicker2}
          </h2>
          {step === 1 && <p className={`text-[11px] mt-1 ${muted}`}>{copy.sub1}</p>}
        </div>
        {onClose && (
          <button
            type="button"
            onClick={onClose}
            aria-label={isAr ? 'إغلاق' : 'Close'}
            className={`w-9 h-9 rounded-full grid place-items-center shrink-0 cursor-pointer ${chip}`}
          >
            <X className="w-4 h-4" />
          </button>
        )}
      </div>

      {step === 1 && (
        <>
          {kindOptions.length > 1 && (
            <div className={`mt-4 flex rounded-full border p-0.5 ${line}`}>
              {kindOptions.map((option) => {
                const active = option === kind;
                return (
                  <button
                    key={option}
                    type="button"
                    onClick={() => setKind(option)}
                    aria-pressed={active}
                    className={`flex-1 px-2 py-2 rounded-full text-[11px] font-bold transition-colors cursor-pointer ${
                      active ? (isDark ? 'bg-[#f5f2eb] text-[#0d0d10]' : 'bg-[#0d0d10] text-white') : muted
                    }`}
                  >
                    {copy[option]}
                  </button>
                );
              })}
            </div>
          )}

          {kind === 'shoe' ? footSlider() : (
            <>
              {heightSlider()}
              {weightSlider()}
            </>
          )}

          <div className={`mt-5 flex items-center justify-between gap-3 rounded-2xl border px-3.5 py-3 ${line} ${field}`}>
            <div>
              <p className={`text-[10px] font-bold uppercase tracking-[0.14em] ${muted}`}>{copy.live}</p>
              <p className={`text-[10px] mt-0.5 ${muted}`}>{touched ? copy.liveSub : copy.liveHint}</p>
            </div>
            <p aria-live="polite" dir="ltr" className="text-2xl font-black leading-none shrink-0">
              {resolution?.size || '—'}
            </p>
          </div>

          <p className={`mt-3 text-[10px] leading-relaxed text-center ${muted}`}>{copy.privacy}</p>

          <div className={`mt-4 ${actions}`}>
            <button
              type="button"
              onClick={() => setStep(2)}
              disabled={!resolution}
              className={`w-full h-12 rounded-2xl font-black text-sm flex items-center justify-center gap-2 transition-opacity cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed ${ink}`}
            >
              {copy.cont}
              <span aria-hidden="true">{isAr ? '←' : '→'}</span>
            </button>
          </div>
        </>
      )}

      {step === 2 && (
        <>
          <button
            type="button"
            onClick={() => setStep(1)}
            className={`mt-3 inline-flex items-center gap-1.5 text-[11px] font-bold cursor-pointer ${muted}`}
          >
            <span aria-hidden="true">{isAr ? '→' : '←'}</span>
            {copy.back}
          </button>

          <div className="mt-5 flex justify-center">
            <div className="w-[112px] h-[112px] rounded-full border-2 border-[var(--oz-accent)] grid place-content-center text-center">
              <span dir="ltr" className="text-[34px] font-black leading-none">{target}</span>
              <span className="mt-1.5 text-[10px] font-bold uppercase tracking-[0.14em] text-[var(--oz-accent)]">
                {copy.bestFit}
              </span>
            </div>
          </div>

          <p className="mt-4 text-center text-[12px] leading-relaxed">{why}</p>

          <div className="mt-4">
            <div className="flex items-center justify-between gap-2">
              <span className={`text-[10px] font-bold uppercase tracking-[0.16em] ${muted}`}>
                {copy.preference}
              </span>
              <span className="text-[11px] font-bold">{copy.prefWords[preference]}</span>
            </div>
            <input
              type="range"
              min={0}
              max={4}
              step={1}
              value={preference}
              onChange={(e) => setPreference(Number(e.target.value))}
              aria-label={copy.preference}
              aria-valuetext={copy.prefWords[preference]}
              className="oz-range mt-2.5"
            />
            <div className={`mt-1.5 flex justify-between text-[10px] font-bold ${muted}`}>
              <span>{copy.prefSnug}</span>
              <span>{copy.prefIdeal}</span>
              <span>{copy.prefRoomy}</span>
            </div>
            {preference !== 2 && !resolution?.moved && (
              <p className={`mt-1.5 text-[10px] leading-relaxed ${muted}`}>{copy.prefIdle}</p>
            )}
          </div>

          <div className={`mt-5 rounded-2xl border ${line} ${field}`}>
            <div className={`flex items-center justify-between gap-3 px-3.5 py-2.5 border-b ${line}`}>
              <span className={`text-[11px] font-bold ${muted}`}>
                {kind === 'shoe' ? copy.rowFoot : copy.rowHeight}
              </span>
              <span dir="ltr" className="text-[11px] font-bold">
                {kind === 'shoe'
                  ? formatFoot(footCm, footUnit === 'in' ? 'in' : 'cm')
                  : `${Math.round(heightCm)} cm · ${formatHeight(heightCm, 'ftin')}`}
              </span>
            </div>

            {kind !== 'shoe' && (
              <div className={`flex items-center justify-between gap-3 px-3.5 py-2.5 border-b ${line}`}>
                <span className={`text-[11px] font-bold ${muted}`}>{copy.rowWeight}</span>
                <span dir="ltr" className="text-[11px] font-bold">
                  {weightUnit === 'lb' ? `${kgToLb(weightKg)} lb` : `${Math.round(weightKg)} kg`}
                </span>
              </div>
            )}

            <div className={`flex items-start justify-between gap-3 px-3.5 py-2.5 ${advisor?.ladder.stockKnown ? `border-b ${line}` : ''}`}>
              <span className={`text-[11px] font-bold shrink-0 ${muted}`}>{copy.rowRule}</span>
              <span className="text-[11px] text-end leading-relaxed">{advisor?.note}</span>
            </div>

            {advisor?.ladder.stockKnown && (
              <div className="flex items-center justify-between gap-3 px-3.5 py-2.5">
                <span className={`text-[11px] font-bold ${muted}`}>{copy.rowStock}</span>
                {resolution?.outOfStock ? (
                  <span className="text-[11px] font-bold text-amber-600 dark:text-amber-400 text-end">
                    {resolution.inStockSize
                      ? `${copy.closest}: ${resolution.inStockSize}`
                      : copy.oos}
                  </span>
                ) : (
                  <span className="text-[11px] font-bold text-emerald-600 dark:text-emerald-400 inline-flex items-center gap-1">
                    <Check className="w-3.5 h-3.5" />
                    {copy.inStock}
                  </span>
                )}
              </div>
            )}
          </div>

          <div className="mt-5">
            <p className={`text-[10px] font-bold uppercase tracking-[0.14em] ${muted}`}>{copy.scale}</p>
            <div className="mt-2 flex flex-wrap gap-1.5">
              {advisor?.ladder.sizes.map((size) => {
                const isPick = size === target;
                const soldOut = advisor.ladder.stockKnown && (advisor.ladder.stock[size] ?? 0) <= 0;
                return (
                  <span
                    key={size}
                    dir="ltr"
                    className={`min-w-9 h-9 px-2.5 grid place-items-center rounded-full border text-[11px] font-bold ${
                      isPick
                        ? `${isDark ? 'bg-[#f5f2eb] text-[#0d0d10] border-transparent' : 'bg-[#0d0d10] text-white border-transparent'}`
                        : soldOut
                          ? `${line} ${muted} line-through opacity-50`
                          : line
                    }`}
                  >
                    {size}
                  </span>
                );
              })}
            </div>
          </div>

          <p className={`mt-4 text-[10px] leading-relaxed ${muted}`}>
            {advisor?.chart ? `${advisor.chart.caveat} ` : ''}
            {advisor?.chart ? copy.chartGuide : copy.guide}
          </p>

          <div className={`mt-4 ${actions}`}>
          <button
            type="button"
            onClick={() => {
              if (!target) return;
              if (onAddToBag) {
                onAddToBag(target);
                onClose?.();
                return;
              }
              if (onSelectSize) {
                onSelectSize(target);
                onClose?.();
                return;
              }
              onBrowse?.();
            }}
            disabled={!target || Boolean(resolution?.outOfStock && !resolution?.inStockSize)}
            className={`w-full h-12 rounded-2xl font-black text-sm transition-opacity cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed ${ink}`}
          >
            {resolution?.outOfStock && !resolution?.inStockSize
              ? copy.unavailable
              : onAddToBag
                ? copy.addToBag(target)
                : onSelectSize
                  ? copy.pick(target)
                  : copy.browse}
          </button>

          <div className="mt-3 flex items-center justify-center gap-4">
            {onAddToBag && onSelectSize && target && (
              <button
                type="button"
                onClick={() => {
                  onSelectSize(target);
                  onClose?.();
                }}
                className={`text-[10px] font-bold uppercase tracking-[0.12em] cursor-pointer ${muted}`}
              >
                {copy.pickOnPage(target)}
              </button>
            )}
            <button
              type="button"
              onClick={() => setStep(1)}
              className={`text-[10px] font-bold uppercase tracking-[0.12em] cursor-pointer ${muted}`}
            >
              {copy.back}
            </button>
          </div>
          </div>
        </>
      )}
    </div>
  );
};

export default SizeAdvisor;
