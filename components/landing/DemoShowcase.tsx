import React from 'react';
import { Minus, Plus, ShoppingBag, Trash2 } from 'lucide-react';
import type { DemoShowcaseItem } from '../../data/demoScenes';
import type { CartItem, Product } from '../../types';
import { formatUnitLabel } from '../../utils/productVariants';
import type { AuthMode } from '../auth/AuthModal';
import { SceneBundlePanel } from '../viewer/SceneBundlePanel';
import { StoreViewer } from '../viewer/StoreViewer';

interface DemoShowcaseProps {
  items: DemoShowcaseItem[];
  selectedDemoId: string;
  onSelectDemo: (id: string) => void;
  demoCart: CartItem[];
  demoCount: number;
  demoTotal: number;
  demoSavings: number;
  onAddDemoItem: (product: Product) => void;
  onAddDemoBundle: (products: Product[]) => void;
  onUpdateDemoQty: (key: string, delta: number) => void;
  onRemoveDemoItem: (key: string) => void;
  onClearDemoCart: () => void;
  onCtaAction: (mode?: AuthMode) => void;
}

export const DemoShowcase: React.FC<DemoShowcaseProps> = ({
  items,
  selectedDemoId,
  onSelectDemo,
  demoCart,
  demoCount,
  demoTotal,
  demoSavings,
  onAddDemoItem,
  onAddDemoBundle,
  onUpdateDemoQty,
  onRemoveDemoItem,
  onClearDemoCart,
  onCtaAction,
}) => {
  const activeDemo = items.find((item) => item.id === selectedDemoId) || items[0];

  return (
    <section id="demo" className="bg-surface border-y border-line py-20 lg:py-24">
      <div className="max-w-7xl mx-auto px-6 space-y-10">
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-5">
          <div className="space-y-2">
            <p className="text-xs font-medium text-ink-subtle">معاينة تفاعلية مباشرة</p>
            <h2
              className="text-2xl lg:text-3xl font-bold text-ink tracking-tight"
              style={{ textWrap: 'balance' }}
            >
              تجربة الشراء من الصورة الواحدة
            </h2>
            <p className="text-sm text-ink-muted max-w-2xl leading-relaxed">
              بدّل بين القطاعات التجارية أدناه واضغط على أي نقطة داخل المشهد لاختبار اختيار المقاس واللون والكمية وإضافتها مباشرة إلى السلة.
            </p>
          </div>

          <div
            role="tablist"
            aria-label="القطاعات التجريبية"
            className="flex items-center gap-1 p-1 bg-white border border-line rounded-xl overflow-x-auto shrink-0"
          >
            {items.map((item) => {
              const active = selectedDemoId === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => onSelectDemo(item.id)}
                  className={`px-3.5 py-2 text-xs font-semibold rounded-lg transition-colors duration-150 whitespace-nowrap shrink-0 cursor-pointer ${
                    active
                      ? 'bg-ink text-white'
                      : 'text-ink-muted hover:text-ink'
                  }`}
                >
                  {item.label}
                </button>
              );
            })}
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
          <div className="lg:col-span-8 h-[420px] sm:h-[500px] p-2 bg-white border border-line rounded-2xl">
            <div className="w-full h-full rounded-xl overflow-hidden bg-surface">
              <StoreViewer
                sections={[activeDemo.section]}
                currency={activeDemo.currency}
                accentColor="#111111"
                onAddToCart={onAddDemoItem}
                compact
              />
            </div>
          </div>

          <div className="lg:col-span-4 bg-white border border-line rounded-2xl p-6 flex flex-col justify-between">
            <div className="space-y-4">
              <div>
                <div className="text-xs font-medium text-ink-subtle">
                  {activeDemo.platformLabel}
                </div>
                <h3 className="text-lg font-bold text-ink mt-1">{activeDemo.vertical}</h3>
                <p className="text-xs text-ink-muted mt-1 leading-relaxed">
                  {activeDemo.section.summary}
                </p>
              </div>

              <div className="border-t border-line pt-4">
                <div className="flex items-center justify-between text-xs font-bold text-ink mb-3">
                  <span className="inline-flex items-center gap-1.5">
                    <ShoppingBag size={14} className="text-ink" />
                    <span>سلة التجربة التفاعلية</span>
                  </span>
                  <div className="flex items-center gap-2.5">
                    <span className="tabular-nums text-ink-muted font-medium">
                      {demoCount} قطعة
                    </span>
                    {demoCart.length > 0 && (
                      <button
                        type="button"
                        onClick={onClearDemoCart}
                        className="text-[11px] font-semibold text-red-600 hover:underline cursor-pointer"
                      >
                        تفريغ
                      </button>
                    )}
                  </div>
                </div>

                {demoCart.length === 0 ? (
                  <div className="py-10 text-center text-xs text-ink-muted border border-dashed border-line-strong rounded-xl bg-surface px-5 leading-relaxed">
                    انقر على النقاط داخل الصورة أو اختر المقاس واللون من البطاقات بالأسفل لإضافة المنتج هنا
                  </div>
                ) : (
                  <div className="space-y-2.5 max-h-60 overflow-y-auto">
                    {demoCart.map((item) => {
                      const key = item.cartKey || item.id;
                      const unitText = formatUnitLabel(item.unit, item.unitValue);
                      return (
                        <div
                          key={key}
                          className="bg-surface border border-line rounded-xl p-3 text-xs space-y-2"
                        >
                          <div className="flex items-start justify-between gap-2">
                            <div className="min-w-0 space-y-1">
                              <div className="font-bold text-ink leading-snug line-clamp-1">
                                {item.name}
                              </div>
                              {(item.selectedSize || item.selectedColor || unitText) && (
                                <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-ink-muted">
                                  {item.selectedColor && (
                                    <span className="inline-flex items-center gap-1">
                                      <span
                                        className="w-2.5 h-2.5 rounded-full border border-line-strong"
                                        style={{ backgroundColor: item.selectedColor.hex }}
                                      />
                                      <span>{item.selectedColor.name}</span>
                                    </span>
                                  )}
                                  {item.selectedColor && (item.selectedSize || unitText) && (
                                    <span aria-hidden="true">·</span>
                                  )}
                                  {item.selectedSize && (
                                    <span className="font-semibold text-ink">
                                      {item.selectedSize}
                                    </span>
                                  )}
                                  {item.selectedSize && unitText && (
                                    <span aria-hidden="true">·</span>
                                  )}
                                  {unitText && <span>{unitText}</span>}
                                </div>
                              )}
                            </div>
                            <button
                              type="button"
                              onClick={() => onRemoveDemoItem(key)}
                              aria-label="حذف"
                              className="text-ink-subtle hover:text-red-600 cursor-pointer shrink-0 p-0.5 transition-colors"
                            >
                              <Trash2 size={13} />
                            </button>
                          </div>
                          <div className="flex items-center justify-between gap-2 pt-0.5">
                            <div className="inline-flex items-center border border-line rounded-lg bg-canvas">
                              <button
                                type="button"
                                onClick={() => onUpdateDemoQty(key, -1)}
                                aria-label="تقليل الكمية"
                                className="p-1.5 text-ink-soft hover:text-ink cursor-pointer"
                              >
                                <Minus size={11} />
                              </button>
                              <span className="w-5 text-center text-[11px] font-bold text-ink tabular-nums">
                                {item.quantity}
                              </span>
                              <button
                                type="button"
                                onClick={() => onUpdateDemoQty(key, 1)}
                                aria-label="زيادة الكمية"
                                className="p-1.5 text-ink-soft hover:text-ink cursor-pointer"
                              >
                                <Plus size={11} />
                              </button>
                            </div>
                            <span className="font-extrabold text-ink tabular-nums">
                              {item.price * item.quantity} ج.م
                            </span>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>

            <div className="pt-4 mt-5 border-t border-line space-y-2.5">
              {demoSavings > 0 && (
                <div className="flex items-center justify-between text-xs text-gold-600 font-bold">
                  <span>إجمالي التوفير من الخصم</span>
                  <span className="tabular-nums">-{demoSavings} ج.م</span>
                </div>
              )}
              <div className="flex items-center justify-between text-sm">
                <span className="text-ink-muted font-medium">إجمالي الباقة المختارة</span>
                <span className="text-xl font-bold text-ink tabular-nums">
                  {demoTotal} ج.م
                </span>
              </div>
              <button
                type="button"
                onClick={() => onCtaAction('register')}
                className="w-full py-2.5 px-4 bg-ink hover:bg-ink-soft text-white rounded-xl text-xs font-semibold transition-colors duration-150 cursor-pointer"
              >
                اصنع مشهداً مشابهاً لمتجرك الآن
              </button>
            </div>
          </div>
        </div>

        {/* Hotspot-Studio-Style Scene Breakdown & Bundle Cart Bar */}
        <div className="pt-2">
          <SceneBundlePanel
            sceneName={activeDemo.section.name}
            products={activeDemo.section.products}
            currency={activeDemo.currency}
            accentColor="#111111"
            brandFallback={activeDemo.platformLabel}
            bundleDiscountPct={15}
            onAddToCart={onAddDemoItem}
            onAddAllToCart={onAddDemoBundle}
            compact
          />
        </div>
      </div>
    </section>
  );
};
