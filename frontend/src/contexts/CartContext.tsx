import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import type { ReactNode } from "react";
import type { Product } from "../services/api";
import { productsApi } from "../services/api";
import { useAuth } from "./AuthContext";
import { useToast } from "./ToastContext";
import { useLang } from "../i18n/LanguageContext";

/** Pre-v7.26 shared cart key (every account + guest read the same cart).
 *  Kept only for the one-time migration below. */
export const CART_STORAGE_KEY = "fm_cart";

/** Per-account cart key (v7.26 root-cause fix): the cart used to live
 *  under one shared localStorage key, so items added as account A were
 *  still there after logging in as account B. Each account — and guests
 *  — now has its own key, so switching accounts loads that account's
 *  cart (empty if it never carted anything). */
export function cartKeyFor(userId?: number | null): string {
  return userId ? `fm_cart_${userId}` : "fm_cart_guest";
}

export interface CartLine {
  product: Product;
  qty: number;
}

/** What a checkout revalidation found (audit v6 P0-4). */
export interface RevalidateResult {
  /** Lines dropped because the listing is sold out (or gone). */
  removedNames: string[];
  /** True when any kept line's price changed since it was added. */
  priceChanged: boolean;
  /** Lines whose quantity was clamped down to the live stock. */
  qtyAdjusted: Array<{ name: string; qty: number }>;
  /** True when at least one line could not be refetched at all — the
   *  drawer keeps the snapshot for those lines and says so. */
  refreshFailed: boolean;
}

export type CartDrawerView = "cart" | "checkout";

interface CartCtx {
  lines: CartLine[];
  count: number;
  subtotal: number;
  add: (product: Product, qty?: number) => void;
  remove: (productId: number) => void;
  setQty: (productId: number, qty: number) => void;
  clear: () => void;
  /** Re-fetch every line's live price + stock and update the snapshot:
   *  sold-out lines are dropped, quantities are clamped to live stock,
   *  prices are refreshed. The drawer calls this when checkout opens, so
   *  the subtotal shown before Place Order is never a stale snapshot. */
  revalidate: () => Promise<RevalidateResult>;
  revalidating: boolean;
  drawerOpen: boolean;
  drawerView: CartDrawerView;
  openCart: (view?: CartDrawerView) => void;
  openCheckout: () => void;
  closeCart: () => void;
  setDrawerView: (view: CartDrawerView) => void;
}

const Ctx = createContext<CartCtx | null>(null);

function isValidLine(v: unknown): v is CartLine {
  if (!v || typeof v !== "object") return false;
  const line = v as { product?: unknown; qty?: unknown };
  if (!line.product || typeof line.product !== "object") return false;
  const p = line.product as { id?: unknown; price_per_unit?: unknown; quantity?: unknown };
  return (
    typeof p.id === "number" &&
    typeof p.price_per_unit === "number" &&
    typeof p.quantity === "number" &&
    typeof line.qty === "number" &&
    line.qty > 0
  );
}

/** Corrupt or foreign stored JSON must never break the shop: fall back
 *  to an empty cart and drop the bad value on the next persist.
 *  One-time migration (v7.26): a browser that still has the old shared
 *  `fm_cart` value and no value under the new per-account key adopts the
 *  old cart once — whoever loads first claims it (single-user machine:
 *  the person at the keyboard owns that cart) — then the legacy key is
 *  removed, so later account switches never see it again. */
function loadStoredLines(key: string): CartLine[] {
  try {
    let raw = localStorage.getItem(key);
    if (!raw && key !== CART_STORAGE_KEY) {
      const legacy = localStorage.getItem(CART_STORAGE_KEY);
      if (legacy) {
        raw = legacy;
        try {
          localStorage.setItem(key, legacy);
          localStorage.removeItem(CART_STORAGE_KEY);
        } catch {
          // Storage blocked: the in-memory cart still works.
        }
      }
    }
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(isValidLine);
  } catch {
    return [];
  }
}

export function CartProvider({ children }: { children: ReactNode }) {
  const { toast } = useToast();
  const { t } = useLang();
  // v7.26: the cart is keyed by account (useAuth is available — the
  // CartProvider sits inside the AuthProvider in main.tsx). Switching
  // accounts swaps the whole cart: the effect below loads the new
  // account's lines, so account B never sees account A's cart.
  const { user } = useAuth();
  const storageKey = cartKeyFor(user?.id);
  const keyRef = useRef(storageKey);
  const [lines, setLines] = useState<CartLine[]>(() => loadStoredLines(storageKey));
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [drawerView, setDrawerView] = useState<CartDrawerView>("cart");
  const toastRef = useRef(toast);
  toastRef.current = toast;
  const tRef = useRef(t);
  tRef.current = t;

  useEffect(() => {
    if (keyRef.current === storageKey) return;
    keyRef.current = storageKey;
    setLines(loadStoredLines(storageKey));
  }, [storageKey]);

  useEffect(() => {
    try {
      localStorage.setItem(keyRef.current, JSON.stringify(lines));
    } catch {
      // Storage full/blocked (private mode): the cart still works in memory.
    }
  }, [lines]);

  const add = useCallback((product: Product, qty = 1) => {
    if (product.quantity <= 0) return;
    const wanted = Math.max(1, qty);
    setLines((prev) => {
      const i = prev.findIndex((l) => l.product.id === product.id);
      if (i >= 0) {
        const next = [...prev];
        // Never exceed available stock; keep the freshest product snapshot.
        next[i] = { product, qty: Math.min(product.quantity, prev[i].qty + wanted) };
        return next;
      }
      return [...prev, { product, qty: Math.min(product.quantity, wanted) }];
    });
    toastRef.current(tRef.current("cartAdded"), "success");
  }, []);

  const remove = useCallback((productId: number) => {
    setLines((prev) => prev.filter((l) => l.product.id !== productId));
  }, []);

  const setQty = useCallback((productId: number, qty: number) => {
    setLines((prev) =>
      prev.map((l) =>
        l.product.id === productId
          ? { ...l, qty: Math.min(l.product.quantity, Math.max(1, qty)) }
          : l
      )
    );
  }, []);

  const clear = useCallback(() => setLines([]), []);

  const [revalidating, setRevalidating] = useState(false);
  const linesRef = useRef(lines);
  linesRef.current = lines;

  const revalidate = useCallback(async (): Promise<RevalidateResult> => {
    const current = linesRef.current;
    if (current.length === 0) {
      return { removedNames: [], priceChanged: false, qtyAdjusted: [], refreshFailed: false };
    }
    setRevalidating(true);
    const result: RevalidateResult = { removedNames: [], priceChanged: false, qtyAdjusted: [], refreshFailed: false };
    try {
      const fresh = await Promise.all(
        current.map(async (line) => {
          try {
            return { line, product: await productsApi.get(line.product.id) };
          } catch {
            result.refreshFailed = true;
            return { line, product: null };
          }
        })
      );
      const next: CartLine[] = [];
      for (const { line, product } of fresh) {
        if (!product) {
          // Unverifiable line: keep the snapshot (fail-open, the drawer
          // shows a warning) rather than dropping a real item.
          next.push(line);
          continue;
        }
        if (product.quantity <= 0) {
          result.removedNames.push(line.product.name);
          continue;
        }
        const nextLine: CartLine = { product, qty: line.qty };
        if (product.price_per_unit !== line.product.price_per_unit) result.priceChanged = true;
        if (line.qty > product.quantity) {
          nextLine.qty = product.quantity;
          result.qtyAdjusted.push({ name: product.name, qty: product.quantity });
        }
        next.push(nextLine);
      }
      setLines(next);
    } finally {
      setRevalidating(false);
    }
    return result;
  }, []);

  const openCart = useCallback((view: CartDrawerView = "cart") => {
    setDrawerView(view);
    setDrawerOpen(true);
  }, []);
  const openCheckout = useCallback(() => openCart("checkout"), [openCart]);
  const closeCart = useCallback(() => setDrawerOpen(false), []);

  const value = useMemo<CartCtx>(() => {
    // The badge counts DISTINCT products (cart lines), never total
    // quantity: adding 1 kg of tomato then raising it to 2 kg adds no
    // new product, so the badge stays 1. Only adding or removing a
    // line changes it (Maruf's report, v7).
    const count = lines.length;
    const subtotal = lines.reduce((s, l) => s + l.qty * l.product.price_per_unit, 0);
    return {
      lines,
      count,
      subtotal,
      add,
      remove,
      setQty,
      clear,
      revalidate,
      revalidating,
      drawerOpen,
      drawerView,
      openCart,
      openCheckout,
      closeCart,
      setDrawerView,
    };
  }, [lines, drawerOpen, drawerView, add, remove, setQty, clear, revalidate, revalidating, openCart, openCheckout, closeCart]);

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useCart(): CartCtx {
  const ctx = useContext(Ctx);
  if (!ctx) throw new Error("useCart must be used within CartProvider");
  return ctx;
}
