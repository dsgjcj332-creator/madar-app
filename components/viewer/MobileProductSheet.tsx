import React, { useEffect, useRef, useState } from 'react';
import type { CurrencyCode, Product } from '../../types';
import { Check, ExternalLink, Minus, Plus, ShoppingBag, X } from 'lucide-react';
import { formatCurrencyLabel, resolveProductVariant } from '../../utils/productVariants';
import { sanitizeExternalUrl } from './viewerUtils';

interface MobileProductSheetProps {
  product: Product;
  currency: CurrencyCode;
  accentColor: string;
  onClose: () => void;
  onAddToCart: (p: Product) => void;
}

export const MobileProductSheet: React.FC<MobileProductSheetProps> = ({
  product,
  currency,
  accentColor,
  onClose,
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
  const sheetRef = useRef<HTMLDivElement>(null);
  const dragRef = useRef({ active: false, startY: 0, offsetY: 0 });
  const safeUrl = sanitizeExternalUrl(product.productUrl);

  useEffect(() => {
    setSelectedSize(product.sizes?.[0]?.label || '');
    setSelectedColorName(product.colors?.[0]?.name || '');
    setQty(1);
    if (sheetRef.current) {
      sheetRef.current.style.transform = 'translate3d(0, 0, 0)';
    }
  }, [product.id]);

  const resolved = resolveProductVariant(product, selectedSize, selectedColorName);
  const currencyLabel = formatCurrencyLabel(currency);

  const handleAdd = () => {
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

  const handleDragStart = (e: React.PointerEvent<HTMLDivElement>) => {
    dragRef.current = { active: true, startY: e.clientY, offsetY: 0 };
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // Ignore if capture is unsupported
    }
  };

  const handleDragMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!dragRef.current.active) return;
    const dy = Math.max(0, e.clientY - dragRef.current.startY);
    dragRef.current.offsetY = dy;
    if (sheetRef.current) {
      sheetRef.current.style.transform = `translate3d(0, ${dy}px, 0)`;
    }
  };

  const handleDragEnd = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!dragRef.current.active) return;
    const dy = dragRef.current.offsetY;
    dragRef.current.active = false;
    try {
      e.currentTarget.releasePointerCapture(e.pointerId);
    } catch {
      // Ignore
    }
    if (dy > 76) {
      onClose();
    } else if (sheetRef.current) {
      sheetRef.current.style.transform = 'translate3d(0, 0, 0)';
    }
  };

  return (
    <div
      dir="rtl"
      onClick={onClose}
      className="fixed inset-0 h-[100dvh] z-[65] bg-black/45 backdrop-blur-[2px] flex items-end justify-center"
    >
      <div
        ref={sheetRef}
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-lg max-h-[72dvh] flex flex-col bg-white text-ink border-t border-line rounded-t-3xl shadow-2xl transition-transform duration-150 ease-out"
      >
        {/* Swipe-down drag handle */}
        <div
          onPointerDown={handleDragStart}
          onPointerMove={handleDragMove}
          onPointerUp={handleDragEnd}
          onPointerCancel={handleDragEnd}
          className="pt-2.5 pb-1.5 px-4 cursor-grab active:cursor-grabbing touch-none shrink-0"
        >
          <div className="w-10 h-1.5 bg-zinc-300 rounded-full mx-auto" />
        </div>

        <div className="overflow-y-auto px-4 pb-2.5 space-y-2.5">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0 text-right">
              <h4 className="font-bold text-base text-ink leading-snug">{product.name}</h4>
              <div className="text-xs text-ink-muted mt-0.5 truncate">
                <span>{product.category}</span>
                {resolved.unitLabel && (
                  <>
                    <span className="mx-1.5" aria-hidden="true">
                      ·
                    </span>
                    <span className="font-semibold text-ink-soft">{resolved.unitLabel}</span>
                  </>
                )}
                {resolved.sku && (
                  <>
                    <span className="mx-1.5" aria-hidden="true">
                      ·
                    </span>
                    <span className="font-mono-code text-ink-muted">{resolved.sku}</span>
                  </>
                )}
              </div>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="إغلاق"
              className="w-11 h-11 -mt-1 -ml-1 flex items-center justify-center text-ink-subtle hover:text-ink rounded-xl hover:bg-surface shrink-0 cursor-pointer"
            >
              <X size={18} />
            </button>
          </div>

          {product.description && (
            <p className="text-xs text-ink-muted leading-relaxed line-clamp-2 text-right">
              {product.description}
            </p>
          )}

          {resolved.colors.length > 0 && (
            <div className="space-y-2 text-right">
              <div className="text-xs text-ink-muted">
                اللون: <span className="font-bold text-ink">{resolved.colorObj?.name}</span>
              </div>
              <div className="flex flex-wrap gap-2.5">
                {resolved.colors.map((c) => {
                  const active = resolved.colorObj?.name === c.name;
                  return (
                    <button
                      key={c.id || c.name}
                      type="button"
                      title={c.name}
                      aria-label={c.name}
                      onClick={() => setSelectedColorName(c.name)}
                      className={`w-9 h-9 rounded-full border cursor-pointer transition-transform ${
                        active
                          ? 'ring-2 ring-ink ring-offset-2 scale-105 border-white'
                          : 'border-line-strong'
                      }`}
                      style={{ backgroundColor: c.hex }}
                    />
                  );
                })}
              </div>
            </div>
          )}

          {resolved.sizes.length > 0 && (
            <div className="space-y-2 text-right">
              <div className="text-xs text-ink-muted">الحجم / المقاس</div>
              <div className="flex flex-wrap gap-2">
                {resolved.sizes.map((s) => {
                  const active = resolved.sizeObj?.label === s.label;
                  return (
                    <button
                      key={s.id || s.label}
                      type="button"
                      onClick={() => setSelectedSize(s.label)}
                      className={`min-h-[40px] px-3.5 py-2 text-xs font-bold rounded-xl border transition-colors cursor-pointer ${
                        active
                          ? 'bg-ink text-white border-ink'
                          : 'bg-white text-ink-soft border-line hover:border-ink/40'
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
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 pt-1 text-xs text-ink-muted text-right">
              {resolved.metaParts.slice(0, 6).map((m, idx) => (
                <span key={`${m.label}-${idx}`}>
                  <span>{m.label}: </span>
                  <span className="font-semibold text-ink">{m.value}</span>
                </span>
              ))}
            </div>
          )}
        </div>

        {/* Sticky Thumb-Zone Footer inside Bottom Sheet */}
        <div className="px-4 pt-3 pb-[max(1rem,env(safe-area-inset-bottom))] border-t border-line bg-surface flex items-center justify-between gap-2 flex-wrap shrink-0">
          <div className="text-right">
            <div className="flex items-baseline flex-wrap gap-1.5 tabular-nums leading-none">
              <span className="text-lg font-extrabold text-ink">{resolved.price}</span>
              <span className="text-xs font-semibold text-ink-muted">{currencyLabel}</span>
              {resolved.compareAt && (
                <>
                  <span className="text-xs text-ink-subtle line-through">{resolved.compareAt}</span>
                  {resolved.discountPct > 0 && (
                    <span className="text-[11px] font-bold text-emerald-700">
                      -{resolved.discountPct}%
                    </span>
                  )}
                </>
              )}
            </div>
            {isLow && <span className="text-[11px] font-semibold text-amber-600">كمية محدودة</span>}
            {isOut && <span className="text-[11px] font-semibold text-red-600">غير متوفر حالياً</span>}
          </div>

          <div className="flex items-center gap-2">
            {!isOut && (
              <div className="inline-flex items-center border border-line-strong rounded-xl bg-white h-11">
                <button
                  type="button"
                  onClick={() => setQty((q) => Math.max(1, q - 1))}
                  aria-label="تقليل الكمية"
                  className="w-10 h-full flex items-center justify-center text-ink-soft hover:text-ink cursor-pointer"
                >
                  <Minus size={15} />
                </button>
                <span className="w-6 text-center text-xs font-bold tabular-nums">{qty}</span>
                <button
                  type="button"
                  onClick={() => setQty((q) => Math.min(99, q + 1))}
                  aria-label="زيادة الكمية"
                  className="w-10 h-full flex items-center justify-center text-ink-soft hover:text-ink cursor-pointer"
                >
                  <Plus size={15} />
                </button>
              </div>
            )}
            {safeUrl && (
              <a
                href={safeUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="h-11 px-3.5 border border-line-strong bg-white text-ink rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap"
              >
                <ExternalLink size={14} />
                <span>التفاصيل</span>
              </a>
            )}
            {!isOut && (
              <button
                type="button"
                onClick={handleAdd}
                className="h-11 px-5 text-white rounded-xl text-xs font-bold inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer active:scale-[0.98] transition-transform"
                style={{ backgroundColor: justAdded ? '#059669' : accentColor }}
              >
                {justAdded ? <Check size={16} /> : <ShoppingBag size={16} />}
                <span>{justAdded ? 'تمت الإضافة' : 'أضف للسلة'}</span>
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
