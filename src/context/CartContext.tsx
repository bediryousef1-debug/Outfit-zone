import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { CartItem, Product, ProductVariant } from '../types';
import { computePairsOffer, EMPTY_PAIRS_OFFER, PairsOffer } from '../utils/pairsOffer';
import { api, CartQuote, CartQuoteLine } from '../services/api';
import { useLanguage } from './LanguageContext';
import { useSale } from './SaleContext';

export interface AddItemResult {
  /** True only when the variant is really present in the cart after the call. */
  ok: boolean;
  /** Quantity of this variant in the cart after the call (0 when ok is false). */
  quantity: number;
}

interface CartContextType {
  items: CartItem[];
  addItem: (product: Product, variant: ProductVariant, quantity?: number) => AddItemResult;
  removeItem: (variantId: string) => void;
  updateQuantity: (variantId: string, quantity: number) => void;
  clearCart: () => void;
  itemCount: number;
  subtotal: number;
  /** اشتري اتنين وخد 10% — 10% off the cheaper pair, shoes only. */
  pairsOffer: PairsOffer;
  /** True when a sale is live and the pairs offer would otherwise have applied: it is paused for the sale. */
  pairsPausedBySale: boolean;
  /** The server's own answer for what this cart costs right now, priced by variant. */
  quote: CartQuote | null;
  /**
   * The server's line for one cart line, by variant id. Its product_id, name,
   * slug and image describe the product that will actually ship, which is not
   * always the product copy the cart saved when the item was added.
   */
  quotedLine: (variantId: string) => CartQuoteLine | null;
  /** Re-ask the server (used after a price change was refused at submit). */
  refreshQuote: () => Promise<void>;
  /** Money the pairs offer takes off one cart line (by variant id). */
  itemDiscount: (variantId: string) => number;
  isCartOpen: boolean;
  setIsCartOpen: (open: boolean) => void;
  notification: string | null;
}

const CartContext = createContext<CartContextType | undefined>(undefined);

const CART_STORAGE_KEY = 'outfit_zone_guest_cart_v1';

/**
 * Drops malformed entries that could crash Cart/Checkout pages (white screen),
 * e.g. items saved by an older version of the app that have no `product` object.
 */
function sanitizeCart(raw: unknown): CartItem[] {
  if (!Array.isArray(raw)) return [];
  const clean: CartItem[] = [];
  for (const entry of raw) {
    if (!entry || typeof entry !== 'object') continue;
    const item = entry as Partial<CartItem>;
    const quantity = Number(item.quantity);
    const unitPrice = Number(item.unitPrice);
    if (
      !item.product ||
      typeof item.product !== 'object' ||
      !item.variantId ||
      !item.productId ||
      !Number.isFinite(quantity) ||
      quantity <= 0 ||
      !Number.isFinite(unitPrice)
    ) {
      continue;
    }
    clean.push({
      productId: String(item.productId),
      product: item.product as Product,
      variantId: String(item.variantId),
      color: item.color || '',
      size: item.size || '',
      quantity: Math.floor(quantity),
      unitPrice,
    });
  }
  return clean;
}

function loadStoredCart(): CartItem[] {
  try {
    const saved = localStorage.getItem(CART_STORAGE_KEY);
    return saved ? sanitizeCart(JSON.parse(saved)) : [];
  } catch {
    return [];
  }
}

export const CartProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { t } = useLanguage();
  const { priceView, live: saleLive } = useSale();

  const [items, setItems] = useState<CartItem[]>(loadStoredCart);
  // Always holds the latest committed cart so addItem can compute its result
  // synchronously (callers like "Order Now" must know the item was really added).
  const itemsRef = useRef<CartItem[]>(items);

  const [isCartOpen, setIsCartOpen] = useState(false);
  const [notification, setNotification] = useState<string | null>(null);
  const notificationTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const commit = useCallback((next: CartItem[]) => {
    itemsRef.current = next;
    setItems(next);
  }, []);

  useEffect(() => {
    try {
      localStorage.setItem(CART_STORAGE_KEY, JSON.stringify(items));
    } catch {
      // storage unavailable
    }
  }, [items]);

  useEffect(() => {
    return () => {
      if (notificationTimer.current) clearTimeout(notificationTimer.current);
    };
  }, []);

  const addItem = (
    product: Product,
    variant: ProductVariant,
    quantity = 1
  ): AddItemResult => {
    const stock = Number(variant?.stock_quantity) || 0;
    const requested = Math.max(1, Math.floor(Number(quantity) || 1));

    if (!product?.id || !variant?.id || stock <= 0) {
      return { ok: false, quantity: 0 };
    }

    const prev = itemsRef.current;
    const existingIdx = prev.findIndex((i) => i.variantId === variant.id);
    let next: CartItem[];
    let finalQty: number;

    if (existingIdx > -1) {
      // Never mutate the existing object: React StrictMode runs updaters twice
      // and a mutation would double-count the quantity.
      finalQty = Math.min(prev[existingIdx].quantity + requested, stock);
      next = prev.map((item, idx) =>
        idx === existingIdx
          ? { ...item, product, quantity: finalQty, unitPrice: product.price }
          : item
      );
    } else {
      finalQty = Math.min(requested, stock);
      next = [
        ...prev,
        {
          productId: product.id,
          product,
          variantId: variant.id,
          color: variant.color,
          size: variant.size,
          quantity: finalQty,
          unitPrice: product.price,
        },
      ];
    }

    commit(next);

    setNotification(
      t('cart.added_notification', '"{name}" ({size}) was added to your bag')
        .replace('{name}', product.name)
        .replace('{size}', variant.size)
    );
    if (notificationTimer.current) clearTimeout(notificationTimer.current);
    notificationTimer.current = setTimeout(() => {
      setNotification(null);
    }, 3000);

    return { ok: true, quantity: finalQty };
  };

  const removeItem = (variantId: string) => {
    commit(itemsRef.current.filter((i) => i.variantId !== variantId));
  };

  const updateQuantity = (variantId: string, quantity: number) => {
    if (quantity <= 0) {
      removeItem(variantId);
      return;
    }
    commit(
      itemsRef.current.map((i) => {
        if (i.variantId !== variantId) return i;
        // Never let the cart exceed the stock known for this variant.
        const stock = i.product?.variants?.find((v) => v.id === variantId)?.stock_quantity;
        const max = typeof stock === 'number' && stock > 0 ? stock : Infinity;
        return { ...i, quantity: Math.min(Math.floor(quantity), max) };
      })
    );
  };

  const clearCart = () => {
    commit([]);
  };

  // The cart is stored with the price it was added at, but a running sale (or
  // the end of one) changes what the item costs now. Everything downstream reads
  // these re-priced lines, so the cart, the drawer and checkout always agree
  // with the price the order will be charged.
  //
  // The price itself comes from the server, keyed on the variant id
  // (/api/cart/quote). Pricing from the cart's own copy of the product was the
  // bug: when a product is replaced or merged in the admin the variant keeps its
  // id but the product behind it changes, so the cart showed one price and the
  // order charged another. The sale map is still the fallback while the first
  // quote is in flight, and still supplies the struck-through comparison price.
  const [quote, setQuote] = React.useState<CartQuote | null>(null);
  const quoteKey = items
    .map((item) => `${item.variantId}x${item.quantity}`)
    .sort()
    .join('|');

  const requestQuote = React.useCallback(async () => {
    if (!items.length) return null;
    const payload = items.map((item) => ({ variant_id: item.variantId, quantity: item.quantity }));
    const next = await api.getCartQuote(payload);
    setQuote(next);
    return next;
  }, [quoteKey]);

  React.useEffect(() => {
    if (!items.length) {
      setQuote(null);
      return;
    }
    let cancelled = false;
    const timer = setTimeout(() => {
      const payload = items.map((item) => ({ variant_id: item.variantId, quantity: item.quantity }));
      api.getCartQuote(payload).then((next) => {
        if (!cancelled) setQuote(next);
      });
    }, 200);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [quoteKey]);

  const quotedUnitPrice = React.useCallback(
    (variantId: string): number | null => {
      const line = quote?.lines?.find((entry) => entry.variant_id === variantId);
      const value = line ? Number(line.unit_price) : NaN;
      return Number.isFinite(value) ? value : null;
    },
    [quote]
  );

  const quotedLine = React.useCallback(
    (variantId: string): CartQuoteLine | null =>
      quote?.lines?.find((entry) => entry.variant_id === variantId) || null,
    [quote]
  );

  const pricedItems = React.useMemo(
    () =>
      items.map((item) => {
        const quoted = quotedUnitPrice(item.variantId);
        const unitPrice = quoted !== null ? quoted : priceView(item.product).price;
        return unitPrice === item.unitPrice ? item : { ...item, unitPrice };
      }),
    [items, priceView, quotedUnitPrice]
  );

  const itemCount = pricedItems.reduce((sum, item) => sum + item.quantity, 0);
  const subtotal = pricedItems.reduce((sum, item) => sum + item.unitPrice * item.quantity, 0);

  // اشتري اتنين وخد 10%: shoes only, the cheaper pair of every two, automatic.
  // While a sale runs the prices are already at the supplier floor, so a further
  // discount would take the order below cost - and the stored order never carried
  // this discount anyway, so the cart would promise a total the order does not have.
  // Same rule as coupons: paused for the whole window, back on by itself after it.
  const rawPairsOffer = React.useMemo(() => computePairsOffer(pricedItems), [pricedItems]);
  const pairsOffer = saleLive ? EMPTY_PAIRS_OFFER : rawPairsOffer;
  const pairsPausedBySale = saleLive && rawPairsOffer.discount > 0;
  const itemDiscount = useCallback(
    (variantId: string) => pairsOffer.byVariant[variantId] || 0,
    [pairsOffer]
  );

  return (
    <CartContext.Provider
      value={{
        items: pricedItems,
        addItem,
        removeItem,
        updateQuantity,
        clearCart,
        itemCount,
        subtotal,
        pairsOffer,
        pairsPausedBySale,
        quote,
        quotedLine,
        refreshQuote: async () => {
          await requestQuote();
        },
        itemDiscount,
        isCartOpen,
        setIsCartOpen,
        notification,
      }}
    >
      {children}
    </CartContext.Provider>
  );
};

export const useCart = () => {
  const context = useContext(CartContext);
  if (!context) {
    throw new Error('useCart must be used within a CartProvider');
  }
  return context;
};
