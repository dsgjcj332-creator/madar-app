import React from 'react';
import type { CurrencyCode, Product } from '../../types';
import { formatUnitLabel } from '../../utils/productVariants';

interface ScenePinsListProps {
  products: Product[];
  currency: CurrencyCode;
  onSelect: (productId: string) => void;
}

export const ScenePinsList: React.FC<ScenePinsListProps> = ({ products, currency, onSelect }) => {
  if (products.length === 0) {
    return (
      <div className="text-center py-6 text-xs text-slate-500">لا توجد نقاط في هذا المشهد بعد.</div>
    );
  }

  return (
    <div className="space-y-2.5">
      <div className="flex items-center justify-between text-xs">
        <span className="font-bold text-slate-900">منتجات هذا المشهد</span>
        <span className="text-[11px] text-slate-500 tabular-nums">{products.length} نقطة</span>
      </div>
      <p className="text-[11px] text-slate-500 leading-relaxed">
        اضغط على أي منتج أدناه أو على نقطته داخل الصورة لتعديل الأحجام والألوان والسعر.
      </p>
      <div className="space-y-2">
        {products.map((p) => {
          const unitText = formatUnitLabel(p.unit, p.unitValue);
          const hasDiscount = typeof p.compareAtPrice === 'number' && p.compareAtPrice > p.price;
          return (
            <button
              key={p.id}
              type="button"
              onClick={() => onSelect(p.id)}
              className="w-full text-right p-2.5 rounded-lg border border-slate-200 hover:border-blue-500 hover:bg-blue-50/30 transition-colors space-y-1.5 cursor-pointer"
            >
              <div className="flex items-start justify-between gap-2">
                <span className="text-xs font-bold text-slate-900 line-clamp-1">{p.name}</span>
                <span className="text-xs font-extrabold text-slate-900 tabular-nums shrink-0">
                  {p.price} {currency}
                </span>
              </div>
              <div className="flex flex-wrap items-center gap-1.5 text-[10px] text-slate-500">
                {hasDiscount && (
                  <span className="line-through text-slate-400 tabular-nums">
                    {p.compareAtPrice}
                  </span>
                )}
                {unitText && (
                  <span className="bg-slate-100 text-slate-700 px-1.5 py-0.5 rounded font-semibold">
                    {unitText}
                  </span>
                )}
                {p.sizes && p.sizes.length > 0 && (
                  <span className="bg-slate-100 text-slate-700 px-1.5 py-0.5 rounded font-semibold">
                    {p.sizes.length} مقاسات
                  </span>
                )}
                {p.colors && p.colors.length > 0 && (
                  <span className="inline-flex items-center gap-1">
                    {p.colors.slice(0, 4).map((c) => (
                      <span
                        key={c.id || c.name}
                        title={c.name}
                        className="w-3 h-3 rounded-full border border-slate-300"
                        style={{ backgroundColor: c.hex }}
                      />
                    ))}
                  </span>
                )}
              </div>
            </button>
          );
        })}
      </div>
    </div>
  );
};
