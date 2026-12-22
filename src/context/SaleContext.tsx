import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { api, SalePayload } from '../services/api';

/**
 * A time-boxed store sale.
 *
 * The shelf price on the product is never touched: while a sale runs, the sale
 * price is what the customer pays, and the shelf price is what gets struck
 * through next to it. The window comes from the server and is enforced again by
 * the database when an order is created, so when `ends_at` passes the store is
 * back to its normal prices with nothing to undo.
 */

export interface SaleWindow {
  name_ar: string;
  name_en: string;
  starts_at: string;
  ends_at: string;
}

export interface PriceView {
  /** The price the customer pays right now. */
  price: number;
  /** The price to strike through next to it, when there is one. */
  compareAt: number | null;
  /** True only while a live sale price is lower than the shelf price. */
  onSale: boolean;
}

interface SaleContextType {
  /** True only while the clock is inside the sale window. */
  live: boolean;
  sale: SaleWindow | null;
  /** Epoch ms of the sale end, for countdowns. */
  endsAt: number | null;
  /** Sale price of a product, or null when it has none in this sale. */
  salePriceFor: (productId?: string | null) => number | null;
  /** Everything a price display needs for one product. */
  priceView: (product: { id?: string; price?: number | null; compare_at_price?: number | null } | null | undefined) => PriceView;
}

const SaleContext = createContext<SaleContextType | undefined>(undefined);

const SALE_CACHE_KEY = 'oz_sale_v1';
const SALE_REFRESH_MS = 5 * 60 * 1000;

function readCachedSale(): SalePayload | null {
  try {
    const raw = localStorage.getItem(SALE_CACHE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as SalePayload;
    if (!parsed || typeof parsed !== 'object' || !parsed.sale) return null;
    return parsed;
  } catch {
    return null;
  }
}

function writeCachedSale(payload: SalePayload) {
  try {
    if (payload.active && payload.sale) {
      localStorage.setItem(SALE_CACHE_KEY, JSON.stringify(payload));
    } else {
      localStorage.removeItem(SALE_CACHE_KEY);
    }
  } catch {
    // storage unavailable
  }
}

export const SaleProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [payload, setPayload] = useState<SalePayload | null>(readCachedSale);
  const [now, setNow] = useState(() => Date.now());
  const fetchedAt = useRef(0);

  const refresh = useCallback(async () => {
    const data = await api.getSale();
    fetchedAt.current = Date.now();
    setPayload(data);
    writeCachedSale(data);
    setNow(Date.now());
  }, []);

  useEffect(() => {
    void refresh();

    const onFocus = () => {
      if (Date.now() - fetchedAt.current > SALE_REFRESH_MS) void refresh();
    };
    const onVisible = () => {
      if (document.visibilityState === 'visible' && Date.now() - fetchedAt.current > SALE_REFRESH_MS) {
        void refresh();
      }
    };

    window.addEventListener('focus', onFocus);
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      window.removeEventListener('focus', onFocus);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [refresh]);

  const sale = payload?.active ? payload.sale : null;
  const startsAt = sale ? new Date(sale.starts_at).getTime() : 0;
  const endsAt = sale ? new Date(sale.ends_at).getTime() : 0;
  const live = Boolean(sale && Number.isFinite(startsAt) && Number.isFinite(endsAt) && now >= startsAt && now < endsAt);

  // Flip the store back to normal prices the moment the window closes, even if
  // the tab stays open, and keep the countdown ticking while it is live.
  useEffect(() => {
    if (!sale) return;
    const end = new Date(sale.ends_at).getTime();
    const start = new Date(sale.starts_at).getTime();
    const next = Date.now() < start ? start : end;
    const delay = Math.min(Math.max(next - Date.now(), 250), 60_000);
    const timer = setTimeout(() => setNow(Date.now()), delay);
    return () => clearTimeout(timer);
  }, [sale, now]);

  const prices = payload?.prices || {};

  const salePriceFor = useCallback(
    (productId?: string | null) => {
      if (!live || !productId) return null;
      const value = prices[String(productId)];
      const price = Number(value);
      return Number.isFinite(price) ? price : null;
    },
    [live, prices]
  );

  const priceView = useCallback(
    (product: { id?: string; price?: number | null; compare_at_price?: number | null } | null | undefined): PriceView => {
      const shelf = Number(product?.price);
      const compare = product?.compare_at_price ?? null;
      const salePrice = salePriceFor(product?.id);
      if (Number.isFinite(shelf) && salePrice !== null && salePrice < shelf) {
        return { price: salePrice, compareAt: shelf, onSale: true };
      }
      return {
        price: Number.isFinite(shelf) ? shelf : 0,
        compareAt: compare === null ? null : Number(compare),
        onSale: false,
      };
    },
    [salePriceFor]
  );

  const value = useMemo<SaleContextType>(
    () => ({
      live,
      sale: sale || null,
      endsAt: live ? endsAt : null,
      salePriceFor,
      priceView,
    }),
    [live, sale, endsAt, salePriceFor, priceView]
  );

  return <SaleContext.Provider value={value}>{children}</SaleContext.Provider>;
};

export const useSale = () => {
  const context = useContext(SaleContext);
  if (!context) {
    throw new Error('useSale must be used within a SaleProvider');
  }
  return context;
};
