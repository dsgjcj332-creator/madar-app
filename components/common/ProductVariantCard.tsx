import React, { useEffect, useState } from 'react';
import { Check, ExternalLink, Minus, Plus, ShoppingBag } from 'lucide-react';
import type { CurrencyCode, Product } from '../../types';
import {
  formatCurrencyLabel,
  resolveProductVariant,
  sanitizeProductUrl,
} from '../../utils/productVariants';

interface ProductVariantCardProps {
  product: Product;
  currency: CurrencyCode;
  accentColor: string;
  sceneName?: string;
  onAddToCart: (product: Product) => void;
  compact?: boolean;
}

export const ProductVariantCard: React.FC<ProductVariantCardProps> = ({
  product,
  currency,
  accentColor,
  sceneName,
  onAddToCart,
  compact = false,
}) => {
  const isOut = product.stockStatus === 'OUT_OF_STOCK';
  const isLow = product.stockStatus === 'LOW_STOCK';
  const [selectedSize, setSelectedSize] = useState<string>(product.sizes?.[0]?.label || '');
  const [selectedColorName, setSelectedColorName] = useState<string>(
    product.colors?.[0]?.name || ''
  );
  const [qty, setQty] = useState<number>(1);
  const [justAdded, setJustAdded] = useState(false);

  useEffect(() => {
    setSelectedSize(product.sizes?.[0]?.label || '');
    setSelectedColorName(product.colors?.[0]?.name || '');
    setQty(1);
  }, [product.id]);

  const resolved = resolveProductVariant(product, selectedSize, selectedColorName);
  const safeUrl = sanitizeProductUrl(product.productUrl);
  const currencyLabel = formatCurrencyLabel(currency);

  const handleAdd = () => {
    if (isOut) return;
    onAddToCart({
      ...product,
      price: resolved.price,
      compareAtPrice: resolved.compareAt,
      sku: resolved.sku,
      selectedSize: resolved.sizeObj?.label,
      selectedColor: resolved.colorObj
        ? { name: resolved.colorObj.name, hex: resolved.colorObj.hex }
        : undefined,
      selectedQuantity: qty,
    });
    setJustAdded(true);
    window.setTimeout(() => setJustAdded(false), 1100);
  };

  return (
    <article
      dir="rtl"
      className={`bg-white border border-line rounded-2xl flex flex-col justify-between text-right transition-colors duration-150 hover:border-ink-subtle ${
        compact ? 'p-4 gap-3' : 'p-5 gap-3.5'
      }`}
    >
      <div className="space-y-2.5">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-ink-muted">
            <span>{product.category}</span>
            {resolved.unitLabel && (
              <>
                <span aria-hidden="true">·</span>
                <span className="font-semibold text-ink-soft">{resolved.unitLabel}</span>
              </>
            )}
            {sceneName && (
              <>
                <span aria-hidden="true">·</span>
                <span className="truncate">{sceneName}</span>
              </>
            )}
            {isOut ? (
              <>
                <span aria-hidden="true">·</span>
                <span className="font-bold text-red-700">غير متوفر</span>
              </>
            ) : isLow ? (
              <>
                <span aria-hidden="true">·</span>
                <span className="font-bold text-gold-600">كمية محدودة</span>
              </>
            ) : resolved.discountPct > 0 ? (
              <>
                <span aria-hidden="true">·</span>
                <span className="font-bold text-gold-600 tabular-nums">
                  خصم {resolved.discountPct}%
                </span>
              </>
            ) : null}
          </div>
          <h4 className="text-sm font-bold text-ink leading-snug line-clamp-2">{product.name}</h4>
        </div>

        {!compact && product.description && (
          <p className="text-xs text-ink-muted leading-relaxed line-clamp-2">
            {product.description}
          </p>
        )}

        {resolved.colors.length > 0 && (
          <div className="space-y-1.5 pt-0.5">
            <div className="text-[11px] text-ink-muted">
              اللون: <span className="font-semibold text-ink">{resolved.colorObj?.name}</span>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {resolved.colors.map((c) => {
                const active = resolved.colorObj?.name === c.name;
                return (
                  <button
                    key={c.id || c.name}
                    type="button"
                    title={c.name}
                    aria-label={c.name}
                    onClick={() => setSelectedColorName(c.name)}
                    className={`w-5 h-5 rounded-full border cursor-pointer transition-transform duration-150 ${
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
          <div className="space-y-1.5 pt-0.5">
            <div className="text-[11px] text-ink-muted">المقاس / الحجم</div>
            <div className="flex flex-wrap gap-1.5">
              {resolved.sizes.map((s) => {
                const active = resolved.sizeObj?.label === s.label;
                return (
                  <button
                    key={s.id || s.label}
                    type="button"
                    onClick={() => setSelectedSize(s.label)}
                    className={`px-2 py-1 text-[11px] font-bold rounded-lg border transition-colors duration-150 cursor-pointer ${
                      active
                        ? 'bg-ink text-white border-ink'
                        : 'bg-surface text-ink-soft border-line hover:border-ink-subtle'
                    }`}
                  >
                    {s.label}
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {resolved.metaParts.length > 0 && (
          <div className="text-[11px] text-ink-muted leading-relaxed pt-0.5 line-clamp-1">
            {resolved.metaParts.slice(0, compact ? 2 : 3).map((m, idx) => (
              <React.Fragment key={`${m.label}-${idx}`}>
                {idx > 0 && (
                  <span className="mx-1.5 text-line-strong" aria-hidden="true">
                    ·
                  </span>
                )}
                <span>
                  {m.label}: <span className="font-semibold text-ink-soft">{m.value}</span>
                </span>
              </React.Fragment>
            ))}
          </div>
        )}
      </div>

      <div className="pt-3 border-t border-line space-y-2.5">
        <div className="flex items-baseline justify-between gap-2">
          <div className="flex items-baseline flex-wrap gap-1.5 tabular-nums">
            <span className="text-base font-extrabold text-ink">{resolved.price}</span>
            <span className="text-[11px] font-semibold text-ink-muted">{currencyLabel}</span>
            {resolved.compareAt && (
              <span className="text-xs text-ink-subtle line-through">{resolved.compareAt}</span>
            )}
          </div>
          {resolved.sku && (
            <span className="text-[10px] font-mono-code text-ink-subtle truncate max-w-[100px]">
              {resolved.sku}
            </span>
          )}
        </div>

        <div className="flex items-center gap-1.5">
          {!isOut ? (
            <>
              <div className="inline-flex items-center border border-line rounded-lg bg-canvas shrink-0">
                <button
                  type="button"
                  onClick={() => setQty((q) => Math.max(1, q - 1))}
                  aria-label="تقليل الكمية"
                  className="p-1.5 text-ink-soft hover:text-ink cursor-pointer"
                >
                  <Minus size={12} />
                </button>
                <span className="w-6 text-center text-xs font-bold text-ink tabular-nums">
                  {qty}
                </span>
                <button
                  type="button"
                  onClick={() => setQty((q) => Math.min(99, q + 1))}
                  aria-label="زيادة الكمية"
                  className="p-1.5 text-ink-soft hover:text-ink cursor-pointer"
                >
                  <Plus size={12} />
                </button>
              </div>
              <button
                type="button"
                onClick={handleAdd}
                className="flex-1 py-2 px-3 text-white rounded-lg text-xs font-bold inline-flex items-center justify-center gap-1.5 transition-opacity duration-150 hover:opacity-90 cursor-pointer whitespace-nowrap"
                style={{ backgroundColor: justAdded ? '#27272A' : accentColor || '#111111' }}
              >
                {justAdded ? <Check size={14} /> : <ShoppingBag size={14} />}
                <span>{justAdded ? 'تمت الإضافة' : 'أضف للسلة'}</span>
              </button>
            </>
          ) : (
            <button
              type="button"
              disabled
              className="flex-1 py-2 px-3 bg-canvas text-ink-subtle rounded-lg text-xs font-bold cursor-not-allowed"
            >
              غير متوفر حالياً
            </button>
          )}
          {safeUrl && (
            <a
              href={safeUrl}
              target="_blank"
              rel="noopener noreferrer"
              aria-label="فتح رابط المنتج"
              className="p-2 border border-line hover:border-ink-subtle hover:bg-canvas text-ink-soft rounded-lg shrink-0 transition-colors"
            >
              <ExternalLink size={14} />
            </a>
          )}
        </div>
      </div>
    </article>
  );
};
