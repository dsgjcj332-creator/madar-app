import React, { useEffect, useState } from 'react';
import type { CurrencyCode, Product } from '../../types';
import { AlertCircle, Check, ExternalLink, Lock, Minus, Plus, ShoppingBag, X } from 'lucide-react';
import { formatCurrencyLabel, resolveProductVariant } from '../../utils/productVariants';
import { sanitizeExternalUrl } from './viewerUtils';

interface ProductNodeProps {
  product: Product;
  currency: CurrencyCode;
  accentColor: string;
  variant: 'lookbook' | 'spotlight';
  inverseScaled?: boolean;
  compact?: boolean;
  hideInlineCard?: boolean;
  interactive: boolean;
  isOpen: boolean;
  onToggle: () => void;
  onAddToCart: (p: Product) => void;
}

export const ProductNode: React.FC<ProductNodeProps> = ({
  product,
  currency,
  accentColor,
  variant,
  inverseScaled = false,
  compact = false,
  hideInlineCard = false,
  interactive,
  isOpen,
  onToggle,
  onAddToCart,
}) => {
  const isOut = product.stockStatus === 'OUT_OF_STOCK';
  const isLow = product.stockStatus === 'LOW_STOCK';
  const [justAdded, setJustAdded] = useState(false);
  const [selectedSize, setSelectedSize] = useState<string>(product.sizes?.[0]?.label || '');
  const [selectedColorName, setSelectedColorName] = useState<string>(
    product.colors?.[0]?.name || ''
  );
  const [qty, setQty] = useState<number>(1);
  const safeUrl = sanitizeExternalUrl(product.productUrl);

  useEffect(() => {
    setSelectedSize(product.sizes?.[0]?.label || '');
    setSelectedColorName(product.colors?.[0]?.name || '');
    setQty(1);
  }, [product.id]);

  const resolved = resolveProductVariant(product, selectedSize, selectedColorName);
  const currencyLabel = formatCurrencyLabel(currency);

  const handleAdd = (e: React.MouseEvent) => {
    e.stopPropagation();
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
    setTimeout(() => setJustAdded(false), 900);
  };

  const isNearTop = product.y < (compact ? 48 : 38);
  const isNearLeft = product.x < 30;
  const isNearRight = product.x > 70;

  const cardHorizontalClass = isNearLeft
    ? 'left-0 translate-x-0'
    : isNearRight
      ? 'right-0 translate-x-0'
      : 'left-1/2 -translate-x-1/2';

  const cardVerticalClass = isNearTop ? 'top-6' : 'bottom-6';

  const anchorTransform = inverseScaled
    ? 'translate(-50%, -50%) scale(var(--inv-scale, 1))'
    : 'translate(-50%, -50%)';

  return (
    <div
      data-hotspot="true"
      dir="rtl"
      className={`absolute ${interactive ? 'pointer-events-auto' : 'pointer-events-none'}`}
      style={{
        top: `${product.y}%`,
        left: `${product.x}%`,
        transform: anchorTransform,
        zIndex: isOpen ? 90 : 10,
      }}
    >
      {/* Generous 44x44px touch target centered directly over the 28px visual pin */}
      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          onToggle();
        }}
        aria-label={product.name}
        className="w-11 h-11 flex items-center justify-center cursor-pointer bg-transparent border-0 p-0 focus:outline-none touch-manipulation"
      >
        <span
          className={`w-7 h-7 rounded-full border-2 border-white flex items-center justify-center shadow-lg transition-transform duration-150 ${
            isOut ? 'bg-red-600/95' : 'bg-slate-900/85'
          } ${isOpen ? 'scale-[1.18] ring-4 ring-white/45' : 'hover:scale-110 active:scale-95'}`}
        >
          <span className="w-2 h-2 rounded-full bg-white" />
        </span>
      </button>

      {isOpen && !hideInlineCard && variant === 'lookbook' && (
        <div
          onClick={(e) => e.stopPropagation()}
          className={`absolute ${cardHorizontalClass} ${cardVerticalClass} w-72 max-h-[360px] overflow-y-auto bg-white text-slate-900 border border-slate-200 shadow-2xl rounded-xl p-3.5 text-right space-y-2`}
        >
          <div className="min-w-0 space-y-1">
            {resolved.sku && (
              <div className="text-[10px] font-extrabold tracking-wider text-slate-500 font-mono-code truncate uppercase">
                {resolved.sku}
              </div>
            )}
            <div className="text-xs font-bold text-slate-900 leading-snug line-clamp-2">
              {product.name}
            </div>
            <div className="text-[11px] text-slate-500 truncate">
              {product.category}
              {resolved.unitLabel && (
                <>
                  <span className="mx-1" aria-hidden="true">
                    ·
                  </span>
                  <span className="font-semibold text-slate-700">{resolved.unitLabel}</span>
                </>
              )}
            </div>

            {resolved.colors.length > 0 && (
              <div className="pt-1 space-y-1">
                <div className="text-[10px] text-slate-500">
                  اللون:{' '}
                  <span className="font-bold text-slate-800">{resolved.colorObj?.name}</span>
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
                        className={`w-5 h-5 rounded-full border cursor-pointer transition-transform ${
                          active
                            ? 'ring-2 ring-slate-900 ring-offset-1 scale-105 border-white'
                            : 'border-slate-300 hover:scale-105'
                        }`}
                        style={{ backgroundColor: c.hex }}
                      />
                    );
                  })}
                </div>
              </div>
            )}

            {resolved.sizes.length > 0 && (
              <div className="pt-0.5 flex flex-wrap gap-1">
                {resolved.sizes.map((s) => {
                  const active = resolved.sizeObj?.label === s.label;
                  return (
                    <button
                      key={s.id || s.label}
                      type="button"
                      onClick={() => setSelectedSize(s.label)}
                      className={`px-2 py-0.5 text-[10px] font-bold rounded-md border transition-colors cursor-pointer ${
                        active
                          ? 'bg-slate-900 text-white border-slate-900'
                          : 'bg-white text-slate-700 border-slate-200 hover:border-slate-400'
                      }`}
                    >
                      {s.label}
                    </button>
                  );
                })}
              </div>
            )}

            {resolved.metaParts.length > 0 && (
              <div className="flex flex-wrap gap-1 pt-0.5">
                {resolved.metaParts.slice(0, 3).map((m, idx) => (
                  <span
                    key={`${m.label}-${idx}`}
                    className="text-[10px] bg-slate-100 text-slate-700 px-1.5 py-0.5 rounded"
                  >
                    <span className="text-slate-500">{m.label}: </span>
                    <span className="font-semibold">{m.value}</span>
                  </span>
                ))}
              </div>
            )}

            <div className="pt-1 flex items-baseline flex-wrap gap-1.5 text-slate-900 tabular-nums">
              <span className="text-base font-extrabold">{resolved.price}</span>
              <span className="text-[11px] font-bold text-slate-500">{currencyLabel}</span>
              {resolved.compareAt && (
                <>
                  <span className="text-[11px] text-slate-400 line-through">
                    {resolved.compareAt}
                  </span>
                  {resolved.discountPct > 0 && (
                    <span className="text-[10px] font-extrabold text-emerald-700 bg-emerald-50 px-1.5 py-0.5 rounded">
                      -{resolved.discountPct}%
                    </span>
                  )}
                </>
              )}
            </div>
            {isOut && <div className="text-[11px] font-semibold text-red-600">غير متوفر حالياً</div>}
          </div>

          <div className="flex items-center gap-1.5 pt-2 border-t border-slate-100">
            {!isOut ? (
              <>
                <div className="inline-flex items-center border border-slate-200 rounded-lg bg-slate-50 shrink-0">
                  <button
                    type="button"
                    onClick={() => setQty((q) => Math.max(1, q - 1))}
                    aria-label="تقليل الكمية"
                    className="p-1.5 text-slate-700 hover:text-slate-900 cursor-pointer"
                  >
                    <Minus size={12} />
                  </button>
                  <span className="w-5 text-center text-[11px] font-bold tabular-nums">{qty}</span>
                  <button
                    type="button"
                    onClick={() => setQty((q) => Math.min(99, q + 1))}
                    aria-label="زيادة الكمية"
                    className="p-1.5 text-slate-700 hover:text-slate-900 cursor-pointer"
                  >
                    <Plus size={12} />
                  </button>
                </div>
                <button
                  type="button"
                  onClick={handleAdd}
                  className="flex-1 py-2 px-3 rounded-lg text-white text-xs font-bold inline-flex items-center justify-center gap-1.5 transition-opacity hover:opacity-90 cursor-pointer whitespace-nowrap"
                  style={{ backgroundColor: justAdded ? '#059669' : accentColor }}
                >
                  {justAdded ? <Check size={14} /> : <ShoppingBag size={14} />}
                  <span>{justAdded ? 'تمت الإضافة' : 'أضف للسلة'}</span>
                </button>
              </>
            ) : safeUrl ? (
              <a
                href={safeUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="flex-1 py-2 px-3 border border-slate-200 rounded-lg flex items-center justify-center gap-1.5 hover:bg-slate-50 text-slate-700 text-xs font-semibold transition-colors"
              >
                <ExternalLink size={14} />
                <span>عرض المنتج</span>
              </a>
            ) : null}
          </div>
        </div>
      )}

      {isOpen && !hideInlineCard && variant === 'spotlight' && (
        <div
          onClick={(e) => e.stopPropagation()}
          className={`absolute ${cardHorizontalClass} ${cardVerticalClass} w-80 ${
            compact ? 'max-h-[290px]' : 'max-h-[70vh]'
          } overflow-y-auto bg-slate-900/95 backdrop-blur-xl text-white border border-white/15 rounded-2xl shadow-2xl`}
        >
          <div className="p-4 space-y-3 text-right">
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <h4 className="font-bold text-sm text-white leading-snug">{product.name}</h4>
                <div className="text-xs text-slate-400 mt-0.5 truncate">
                  <span>{product.category}</span>
                  {resolved.unitLabel && (
                    <>
                      <span className="mx-1.5" aria-hidden="true">
                        ·
                      </span>
                      <span className="text-slate-200 font-semibold">{resolved.unitLabel}</span>
                    </>
                  )}
                  {resolved.sku && (
                    <>
                      <span className="mx-1.5" aria-hidden="true">
                        ·
                      </span>
                      <span className="font-mono-code text-slate-300">{resolved.sku}</span>
                    </>
                  )}
                </div>
              </div>
              <button
                type="button"
                onClick={onToggle}
                aria-label="إغلاق"
                className="p-1 text-slate-400 hover:text-white rounded-md hover:bg-white/10 shrink-0 cursor-pointer"
              >
                <X size={15} />
              </button>
            </div>

            {product.description && (
              <p className="text-xs text-slate-300 leading-relaxed line-clamp-2">
                {product.description}
              </p>
            )}

            {resolved.colors.length > 0 && (
              <div className="space-y-1.5">
                <div className="text-[11px] text-slate-400">
                  اللون:{' '}
                  <span className="font-semibold text-white">{resolved.colorObj?.name}</span>
                </div>
                <div className="flex flex-wrap gap-2">
                  {resolved.colors.map((c) => {
                    const active = resolved.colorObj?.name === c.name;
                    return (
                      <button
                        key={c.id || c.name}
                        type="button"
                        title={c.name}
                        aria-label={c.name}
                        onClick={() => setSelectedColorName(c.name)}
                        className={`w-6 h-6 rounded-full border cursor-pointer transition-transform ${
                          active
                            ? 'ring-2 ring-white ring-offset-2 ring-offset-slate-900 scale-105 border-white'
                            : 'border-white/30 hover:scale-105'
                        }`}
                        style={{ backgroundColor: c.hex }}
                      />
                    );
                  })}
                </div>
              </div>
            )}

            {resolved.sizes.length > 0 && (
              <div className="space-y-1.5">
                <div className="text-[11px] text-slate-400">الحجم / المقاس</div>
                <div className="flex flex-wrap gap-1.5">
                  {resolved.sizes.map((s) => {
                    const active = resolved.sizeObj?.label === s.label;
                    return (
                      <button
                        key={s.id || s.label}
                        type="button"
                        onClick={() => setSelectedSize(s.label)}
                        className={`px-2.5 py-1 text-[11px] font-bold rounded-lg border transition-colors cursor-pointer ${
                          active
                            ? 'bg-white text-slate-900 border-white'
                            : 'bg-white/5 text-slate-200 border-white/15 hover:border-white/40'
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
              <div className="flex flex-wrap gap-1.5 pt-0.5">
                {resolved.metaParts.slice(0, 6).map((m, idx) => (
                  <span
                    key={`${m.label}-${idx}`}
                    className="text-[10px] bg-white/10 text-slate-200 px-2 py-0.5 rounded-md"
                  >
                    <span className="text-slate-400">{m.label}: </span>
                    <span className="font-semibold">{m.value}</span>
                  </span>
                ))}
              </div>
            )}

            <div className="pt-2 flex items-center justify-between gap-2 border-t border-white/10">
              <div className="flex items-baseline flex-wrap gap-1.5 tabular-nums">
                <span className="text-lg font-extrabold text-white">{resolved.price}</span>
                <span className="text-xs font-semibold text-slate-400">{currencyLabel}</span>
                {resolved.compareAt && (
                  <>
                    <span className="text-xs text-slate-500 line-through">
                      {resolved.compareAt}
                    </span>
                    {resolved.discountPct > 0 && (
                      <span className="text-[10px] font-extrabold text-emerald-300 bg-emerald-500/20 px-1.5 py-0.5 rounded">
                        -{resolved.discountPct}%
                      </span>
                    )}
                  </>
                )}
              </div>
              {isLow && (
                <span className="inline-flex items-center gap-1 text-xs font-medium text-amber-400 shrink-0">
                  <AlertCircle size={13} />
                  <span>كمية محدودة</span>
                </span>
              )}
              {isOut && (
                <span className="inline-flex items-center gap-1 text-xs font-medium text-red-400 shrink-0">
                  <Lock size={13} />
                  <span>غير متوفر</span>
                </span>
              )}
            </div>

            <div className="flex items-center gap-2 pt-0.5">
              {!isOut && (
                <>
                  <div className="inline-flex items-center border border-white/20 rounded-xl bg-white/5 shrink-0">
                    <button
                      type="button"
                      onClick={() => setQty((q) => Math.max(1, q - 1))}
                      aria-label="تقليل الكمية"
                      className="p-2 text-slate-300 hover:text-white cursor-pointer"
                    >
                      <Minus size={13} />
                    </button>
                    <span className="w-6 text-center text-xs font-bold tabular-nums">{qty}</span>
                    <button
                      type="button"
                      onClick={() => setQty((q) => Math.min(99, q + 1))}
                      aria-label="زيادة الكمية"
                      className="p-2 text-slate-300 hover:text-white cursor-pointer"
                    >
                      <Plus size={13} />
                    </button>
                  </div>
                  <button
                    type="button"
                    onClick={handleAdd}
                    className="flex-1 py-2.5 px-3 text-white rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 transition-opacity hover:opacity-90 cursor-pointer whitespace-nowrap"
                    style={{ backgroundColor: accentColor }}
                  >
                    {justAdded ? <Check size={15} /> : <ShoppingBag size={15} />}
                    <span>{justAdded ? 'تمت الإضافة' : 'أضف للسلة'}</span>
                  </button>
                </>
              )}
              {safeUrl && (
                <a
                  href={safeUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="py-2.5 px-3 border border-white/20 hover:bg-white/10 text-white rounded-xl text-xs font-semibold inline-flex items-center justify-center gap-1 whitespace-nowrap"
                >
                  <ExternalLink size={14} />
                  <span>الرابط</span>
                </a>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
