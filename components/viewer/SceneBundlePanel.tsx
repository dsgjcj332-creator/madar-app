import React, { useEffect, useMemo, useState } from 'react';
import { Check, ExternalLink, Layers, ShoppingBag } from 'lucide-react';
import type { CurrencyCode, Product } from '../../types';
import {
  formatCurrencyLabel,
  resolveProductVariant,
  sanitizeProductUrl,
} from '../../utils/productVariants';

interface SceneBundlePanelProps {
  sceneName: string;
  products: Product[];
  currency: CurrencyCode;
  accentColor?: string;
  brandFallback?: string;
  bundleDiscountPct?: number;
  onAddToCart: (product: Product) => void;
  onAddAllToCart?: (products: Product[]) => void;
  compact?: boolean;
}

interface VariantSelection {
  size: string;
  color: string;
}

export const SceneBundlePanel: React.FC<SceneBundlePanelProps> = ({
  sceneName,
  products,
  currency,
  accentColor = '#111111',
  brandFallback,
  bundleDiscountPct = 0,
  onAddToCart,
  onAddAllToCart,
  compact = false,
}) => {
  const [selections, setSelections] = useState<Record<string, VariantSelection>>({});
  const [justAddedId, setJustAddedId] = useState<string | null>(null);
  const [justAddedAll, setJustAddedAll] = useState(false);

  useEffect(() => {
    const initial: Record<string, VariantSelection> = {};
    for (const p of products) {
      initial[p.id] = {
        size: p.sizes?.[0]?.label || '',
        color: p.colors?.[0]?.name || '',
      };
    }
    setSelections(initial);
  }, [products]);

  const currencyLabel = formatCurrencyLabel(currency);

  const enrichedList = useMemo(
    () =>
      products.map((product) => {
        const sel = selections[product.id] || {
          size: product.sizes?.[0]?.label || '',
          color: product.colors?.[0]?.name || '',
        };
        const resolved = resolveProductVariant(product, sel.size, sel.color);
        const enriched: Product = {
          ...product,
          price: resolved.price,
          compareAtPrice: resolved.compareAt,
          sku: resolved.sku,
          selectedSize: resolved.sizeObj?.label,
          selectedColor: resolved.colorObj
            ? { name: resolved.colorObj.name, hex: resolved.colorObj.hex }
            : undefined,
          selectedQuantity: 1,
        };
        return { product, resolved, enriched, sel };
      }),
    [products, selections]
  );

  const inStockItems = useMemo(
    () => enrichedList.filter((item) => item.product.stockStatus !== 'OUT_OF_STOCK'),
    [enrichedList]
  );

  const bundleTotal = useMemo(
    () => inStockItems.reduce((sum, item) => sum + Number(item.resolved.price || 0), 0),
    [inStockItems]
  );

  const effectiveDiscountPct =
    bundleDiscountPct > 0 && inStockItems.length >= 2
      ? Math.min(80, Math.round(bundleDiscountPct))
      : 0;
  const discountedBundleTotal =
    effectiveDiscountPct > 0
      ? Math.round(bundleTotal * (1 - effectiveDiscountPct / 100) * 100) / 100
      : bundleTotal;
  const bundleSavings = Math.round((bundleTotal - discountedBundleTotal) * 100) / 100;

  const handleSelectChange = (pid: string, patch: Partial<VariantSelection>) => {
    setSelections((prev) => ({
      ...prev,
      [pid]: {
        size: prev[pid]?.size ?? '',
        color: prev[pid]?.color ?? '',
        ...patch,
      },
    }));
  };

  const handleAddSingle = (id: string, enriched: Product) => {
    onAddToCart(enriched);
    setJustAddedId(id);
    window.setTimeout(() => {
      setJustAddedId((curr) => (curr === id ? null : curr));
    }, 1200);
  };

  const handleAddAll = () => {
    if (inStockItems.length === 0) return;
    const bundlePayload = inStockItems.map((i) => i.enriched);
    if (onAddAllToCart) {
      onAddAllToCart(bundlePayload);
    } else {
      bundlePayload.forEach((p) => onAddToCart(p));
    }
    setJustAddedAll(true);
    window.setTimeout(() => setJustAddedAll(false), 1600);
  };

  if (products.length === 0) return null;

  return (
    <div
      dir="rtl"
      className="bg-white border border-line rounded-2xl overflow-hidden flex flex-col"
    >
      <div className="px-5 py-3.5 border-b border-line bg-surface flex items-center justify-between gap-3">
        <div className="flex items-center gap-2 min-w-0">
          <Layers size={15} className="text-ink shrink-0" />
          <div className="min-w-0">
            <h3 className="text-xs sm:text-sm font-bold text-ink truncate">
              مكونات {sceneName}
            </h3>
            <p className="text-[11px] text-ink-muted truncate">
              اختر المقاس واللون وأضف قطعة واحدة أو المجموعة كاملة للسلة
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          {effectiveDiscountPct > 0 && (
            <span className="px-2.5 py-1 rounded-md bg-emerald-50 border border-emerald-200 text-emerald-800 text-[11px] font-extrabold tabular-nums">
              خصم الباقة {effectiveDiscountPct}%
            </span>
          )}
          <span className="text-[11px] font-bold text-ink-muted tabular-nums">
            {products.length} منتجات
          </span>
        </div>
      </div>

      <div
        className={`divide-y divide-line ${
          compact ? 'grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 divide-y md:divide-y-0' : ''
        }`}
      >
        {enrichedList.map(({ product, resolved, enriched, sel }, idx) => {
          const isOut = product.stockStatus === 'OUT_OF_STOCK';
          const isAdded = justAddedId === product.id;
          const safeUrl = sanitizeProductUrl(product.productUrl);
          const subtitle = product.brand || brandFallback || product.category;

          return (
            <div
              key={product.id}
              className={`p-4 flex flex-col justify-between gap-3 bg-white ${
                compact
                  ? 'border-b border-line md:border-l md:last:border-l-0'
                  : ''
              }`}
            >
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0 space-y-1 flex-1">
                  <div className="flex items-center gap-1.5 text-[10px] font-bold tracking-wide text-ink-subtle uppercase">
                    <span className="w-4 h-4 rounded-full bg-surface border border-line text-ink inline-flex items-center justify-center text-[10px] tabular-nums shrink-0">
                      {idx + 1}
                    </span>
                    <span className="truncate">{subtitle}</span>
                    {resolved.unitLabel && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span className="text-ink-muted">{resolved.unitLabel}</span>
                      </>
                    )}
                  </div>

                  <div className="flex items-start justify-between gap-2">
                    <h4 className="text-xs sm:text-sm font-bold text-ink leading-snug">
                      {product.name}
                    </h4>
                    {safeUrl && (
                      <a
                        href={safeUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        aria-label={`فتح صفحة ${product.name}`}
                        className="text-ink-subtle hover:text-ink p-0.5 shrink-0"
                      >
                        <ExternalLink size={13} />
                      </a>
                    )}
                  </div>

                  <div className="flex items-baseline gap-2 tabular-nums">
                    <span className="text-sm font-extrabold text-ink">
                      {resolved.price} {currencyLabel}
                    </span>
                    {resolved.compareAt && (
                      <span className="text-xs text-ink-subtle line-through">
                        {resolved.compareAt}
                      </span>
                    )}
                    {isOut && (
                      <span className="text-[10px] font-bold text-red-700">غير متوفر</span>
                    )}
                  </div>
                </div>
              </div>

              <div className="space-y-2.5 pt-1">
                {resolved.colors.length > 0 && (
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] text-ink-muted truncate">
                      اللون:{' '}
                      <strong className="text-ink">{resolved.colorObj?.name}</strong>
                    </span>
                    <div className="flex items-center gap-1.5 shrink-0">
                      {resolved.colors.map((c) => {
                        const active = (sel.color || resolved.colorObj?.name) === c.name;
                        return (
                          <button
                            key={c.id || c.name}
                            type="button"
                            title={c.name}
                            aria-label={c.name}
                            onClick={() =>
                              handleSelectChange(product.id, { color: c.name })
                            }
                            className={`w-4 h-4 rounded-full border cursor-pointer transition-transform ${
                              active
                                ? 'ring-2 ring-ink ring-offset-1 scale-105 border-white'
                                : 'border-line-strong hover:scale-105'
                            }`}
                            style={{ backgroundColor: c.hex }}
                          />
                        );
                      })}
                    </div>
                  </div>
                )}

                {resolved.sizes.length > 0 && (
                  <select
                    aria-label={`اختر مقاس أو حجم ${product.name}`}
                    value={sel.size || resolved.sizeObj?.label || ''}
                    onChange={(e) =>
                      handleSelectChange(product.id, { size: e.target.value })
                    }
                    className="w-full h-9 px-3 bg-white border border-line-strong rounded-lg text-xs font-semibold text-ink focus:border-ink outline-none cursor-pointer"
                  >
                    {resolved.sizes.map((s) => (
                      <option key={s.id || s.label} value={s.label}>
                        {s.label}
                        {typeof s.price === 'number'
                          ? ` — ${s.price} ${currencyLabel}`
                          : ''}
                      </option>
                    ))}
                  </select>
                )}

                <button
                  type="button"
                  disabled={isOut}
                  onClick={() => handleAddSingle(product.id, enriched)}
                  className={`w-full h-9 px-3 rounded-lg border text-xs font-bold inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed ${
                    isAdded
                      ? 'bg-ink border-ink text-white'
                      : 'bg-white border-ink text-ink hover:bg-surface'
                  }`}
                >
                  {isAdded ? <Check size={14} /> : <ShoppingBag size={14} />}
                  <span>
                    {isOut
                      ? 'غير متوفر حالياً'
                      : isAdded
                        ? 'تمت الإضافة'
                        : 'أضف للسلة'}
                  </span>
                </button>
              </div>
            </div>
          );
        })}
      </div>

      {/* Bottom Total & Add All to Cart Bar */}
      <div className="px-5 py-4 bg-surface border-t border-line flex flex-wrap items-center justify-between gap-4">
        <div>
          <div className="text-[10px] font-bold tracking-wider text-ink-subtle uppercase">
            إجمالي المجموعة ({inStockItems.length} قطع متوفرة)
          </div>
          <div className="flex items-baseline gap-2 flex-wrap tabular-nums">
            <span className="text-lg font-extrabold text-ink">
              {discountedBundleTotal} {currencyLabel}
            </span>
            {effectiveDiscountPct > 0 && bundleTotal > discountedBundleTotal && (
              <>
                <span className="text-xs text-ink-subtle line-through">{bundleTotal}</span>
                <span className="text-xs font-bold text-emerald-700">
                  توفير {bundleSavings} {currencyLabel}
                </span>
              </>
            )}
          </div>
        </div>

        <button
          type="button"
          disabled={inStockItems.length === 0}
          onClick={handleAddAll}
          className="px-6 py-2.5 rounded-xl text-white text-xs sm:text-sm font-bold inline-flex items-center gap-2 transition-opacity hover:opacity-90 disabled:opacity-45 disabled:cursor-not-allowed cursor-pointer whitespace-nowrap"
          style={{ backgroundColor: justAddedAll ? '#27272A' : accentColor || '#111111' }}
        >
          {justAddedAll ? <Check size={15} /> : <ShoppingBag size={15} />}
          <span>
            {justAddedAll
              ? 'تمت إضافة المجموعة كاملة للسلة'
              : effectiveDiscountPct > 0
                ? `أضف المجموعة كاملة بخصم ${effectiveDiscountPct}%`
                : 'أضف المجموعة كاملة للسلة'}
          </span>
        </button>
      </div>
    </div>
  );
};
