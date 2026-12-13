import React from 'react';
import { Check, Minus, Plus, ShoppingBag, Trash2, X } from 'lucide-react';
import type { CartItem } from '../../types';
import { formatUnitLabel } from '../../utils/productVariants';

interface CartDrawerProps {
  cart: CartItem[];
  count: number;
  total: number;
  totalSavings: number;
  currencyLabel: string;
  accent: string;
  open: boolean;
  checkedOut: boolean;
  onOpen: () => void;
  onClose: () => void;
  onUpdateQty: (key: string, delta: number) => void;
  onRemove: (key: string) => void;
  onClear: () => void;
  onCheckout: () => void;
}

const formatAmount = (val: number): string => {
  const rounded = Math.round((Number(val) || 0) * 100) / 100;
  return Number.isInteger(rounded) ? String(rounded) : rounded.toFixed(2);
};

export const CartDrawer: React.FC<CartDrawerProps> = ({
  cart,
  count,
  total,
  totalSavings,
  currencyLabel,
  accent,
  open,
  checkedOut,
  onOpen,
  onClose,
  onUpdateQty,
  onRemove,
  onClear,
  onCheckout,
}) => {
  if (!open) {
    return (
      <div className="fixed bottom-4 left-3 sm:bottom-6 sm:left-6 z-[60]">
        <button
          type="button"
          onClick={onOpen}
          aria-label="فتح سلة المشتريات"
          className="relative w-12 h-12 sm:w-14 sm:h-14 rounded-full text-white shadow-2xl transition-transform hover:scale-105 active:scale-95 flex items-center justify-center cursor-pointer touch-manipulation"
          style={{ backgroundColor: accent }}
        >
          <ShoppingBag size={22} />
          {count > 0 && (
            <span className="absolute -top-1 -right-1 min-w-[24px] h-6 px-1 rounded-full bg-red-600 text-white text-xs font-extrabold flex items-center justify-center border-2 border-white tabular-nums shadow">
              {count}
            </span>
          )}
        </button>
      </div>
    );
  }

  return (
    <div
      dir="rtl"
      onClick={onClose}
      className="fixed inset-0 z-[80] bg-black/45 backdrop-blur-[2px] flex items-end justify-center sm:inset-auto sm:bottom-6 sm:left-6 sm:bg-transparent sm:backdrop-blur-none sm:block"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-lg max-h-[82dvh] sm:w-96 sm:max-h-[78vh] flex flex-col bg-white text-ink border-t sm:border border-line rounded-t-3xl sm:rounded-2xl shadow-2xl overflow-hidden"
      >
        {/* Mobile drag handle indicator */}
        <div className="pt-2.5 pb-1 sm:hidden shrink-0">
          <div className="w-10 h-1.5 bg-zinc-300 rounded-full mx-auto" />
        </div>

        <div className="px-4 py-3 border-b border-line flex justify-between items-center bg-surface shrink-0">
          <div className="flex items-center gap-2 font-bold text-sm text-ink">
            <ShoppingBag size={16} />
            <span>سلة المشتريات</span>
            {count > 0 && (
              <span className="text-xs font-bold text-ink-muted tabular-nums">({count})</span>
            )}
          </div>
          <div className="flex items-center gap-1.5">
            {cart.length > 0 && (
              <button
                type="button"
                onClick={onClear}
                className="min-h-[36px] px-2 text-xs font-semibold text-red-600 hover:underline cursor-pointer"
              >
                تفريغ
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              aria-label="إغلاق السلة"
              className="w-10 h-10 sm:w-8 sm:h-8 flex items-center justify-center text-ink-subtle hover:text-ink rounded-lg hover:bg-zinc-100 cursor-pointer"
            >
              <X size={18} />
            </button>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto p-4 space-y-3">
          {cart.length === 0 ? (
            <div className="text-center py-8 text-xs text-ink-muted">
              انقر على النقاط داخل الصورة أو اختر من بطاقات المنتجات لإضافتها إلى السلة
            </div>
          ) : (
            cart.map((item) => {
              const key = item.cartKey || item.id;
              const unitText = formatUnitLabel(item.unit, item.unitValue);
              return (
                <div
                  key={key}
                  className="space-y-2 text-xs border-b border-line pb-3 last:border-b-0 last:pb-0"
                >
                  <div className="flex justify-between items-start gap-2">
                    <div className="min-w-0 space-y-1 text-right">
                      <div className="font-bold text-sm text-ink leading-snug">{item.name}</div>
                      {(item.selectedSize || item.selectedColor || unitText) && (
                        <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-ink-muted">
                          {item.selectedColor && (
                            <span className="inline-flex items-center gap-1 text-ink-soft">
                              <span
                                className="w-3 h-3 rounded-full border border-line-strong shrink-0"
                                style={{ backgroundColor: item.selectedColor.hex }}
                              />
                              <span>{item.selectedColor.name}</span>
                            </span>
                          )}
                          {item.selectedSize && (
                            <>
                              {item.selectedColor && <span aria-hidden="true">·</span>}
                              <span className="font-bold text-ink">{item.selectedSize}</span>
                            </>
                          )}
                          {unitText && (
                            <>
                              {(item.selectedColor || item.selectedSize) && (
                                <span aria-hidden="true">·</span>
                              )}
                              <span>{unitText}</span>
                            </>
                          )}
                        </div>
                      )}
                      {item.sku && (
                        <div className="text-[10px] font-mono-code text-ink-subtle">{item.sku}</div>
                      )}
                    </div>
                    <button
                      type="button"
                      onClick={() => onRemove(key)}
                      aria-label="إزالة"
                      className="w-9 h-9 flex items-center justify-center text-ink-subtle hover:text-red-600 rounded-lg hover:bg-red-50 shrink-0 cursor-pointer"
                    >
                      <Trash2 size={15} />
                    </button>
                  </div>

                  <div className="flex items-center justify-between gap-2 pt-0.5">
                    <div className="inline-flex items-center border border-line-strong rounded-xl bg-surface h-9">
                      <button
                        type="button"
                        onClick={() => onUpdateQty(key, -1)}
                        aria-label="تقليل الكمية"
                        className="w-9 h-full flex items-center justify-center text-ink-soft hover:text-ink cursor-pointer"
                      >
                        <Minus size={13} />
                      </button>
                      <span className="w-7 text-center text-xs font-bold tabular-nums">
                        {item.quantity}
                      </span>
                      <button
                        type="button"
                        onClick={() => onUpdateQty(key, 1)}
                        aria-label="زيادة الكمية"
                        className="w-9 h-full flex items-center justify-center text-ink-soft hover:text-ink cursor-pointer"
                      >
                        <Plus size={13} />
                      </button>
                    </div>

                    <div className="text-left tabular-nums">
                      <span className="font-extrabold text-sm text-ink">
                        {formatAmount(item.price * item.quantity)} {currencyLabel}
                      </span>
                      {item.quantity > 1 && (
                        <span className="block text-[10px] text-ink-subtle">
                          {formatAmount(item.price)} {currencyLabel} للواحدة
                        </span>
                      )}
                    </div>
                  </div>
                </div>
              );
            })
          )}
        </div>

        <div className="px-4 pt-3 pb-[max(1rem,env(safe-area-inset-bottom))] sm:pb-4 bg-surface border-t border-line space-y-2.5 shrink-0">
          {totalSavings > 0 && (
            <div className="flex justify-between items-center text-xs text-emerald-700 font-semibold">
              <span>إجمالي التوفير من الخصم</span>
              <span className="tabular-nums">
                -{formatAmount(totalSavings)} {currencyLabel}
              </span>
            </div>
          )}
          <div className="flex justify-between items-center text-sm">
            <span className="text-ink-muted font-semibold">الإجمالي</span>
            <span className="text-lg font-extrabold text-ink tabular-nums">
              {formatAmount(total)} {currencyLabel}
            </span>
          </div>
          <button
            type="button"
            disabled={cart.length === 0}
            onClick={onCheckout}
            className="w-full h-11 px-4 text-white rounded-xl text-xs sm:text-sm font-bold transition-opacity hover:opacity-90 disabled:opacity-40 flex items-center justify-center gap-1.5 cursor-pointer"
            style={{ backgroundColor: checkedOut ? '#059669' : accent }}
          >
            {checkedOut ? (
              <>
                <Check size={16} />
                <span>تم إرسال الطلب بكل الخيارات للمتجر</span>
              </>
            ) : (
              <span>إتمام الطلب</span>
            )}
          </button>
        </div>
      </div>
    </div>
  );
};
