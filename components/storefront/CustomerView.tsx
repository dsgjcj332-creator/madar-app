import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ExternalLink, LayoutGrid, LogOut, Search, X } from 'lucide-react';
import type { CartItem, DisplayMode, Product, Shop, StoreSection } from '../../types';
import { trackStoreAnalyticsEvent } from '../../services/analyticsService';
import { formatCurrencyLabel, getProductCartKey } from '../../utils/productVariants';
import { SceneBundlePanel } from '../viewer/SceneBundlePanel';
import { StoreViewer } from '../viewer/StoreViewer';
import { CartDrawer } from './CartDrawer';

interface CustomerViewProps {
  shop: Shop;
  onExit: () => void;
  embedded?: boolean;
  layoutOverride?: DisplayMode;
}

const LAYOUT_LABELS: Record<DisplayMode, string> = {
  masonry: 'معرض إيكيا',
  grid: 'شبكة منتظمة',
  slider: 'سلايدر أفقي',
  spotlight: 'مشهد واحد',
};

const serializeCartItem = (item: CartItem) => ({
  id: item.id,
  externalProductId: item.externalProductId,
  sku: item.sku,
  name: item.name,
  category: item.category,
  price: item.price,
  compareAtPrice: item.compareAtPrice,
  unit: item.unit,
  unitValue: item.unitValue,
  selectedSize: item.selectedSize,
  selectedColor: item.selectedColor,
  quantity: item.quantity,
  lineTotal: item.price * item.quantity,
  productUrl: item.productUrl,
});

export const CustomerView: React.FC<CustomerViewProps> = ({
  shop,
  onExit,
  embedded = false,
  layoutOverride,
}) => {
  const storageKey = `madar_cart_${shop.id}`;
  const [cart, setCart] = useState<CartItem[]>(() => {
    try {
      const raw = window.sessionStorage.getItem(storageKey);
      if (!raw) return [];
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  });
  const [cartOpen, setCartOpen] = useState(false);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [checkedOut, setCheckedOut] = useState(false);
  const [layoutMode, setLayoutMode] = useState<DisplayMode>(
    layoutOverride || shop.displayMode || 'masonry'
  );
  const [selectedCategory, setSelectedCategory] = useState<string>('ALL');
  const [bundleSearch, setBundleSearch] = useState<string>('');
  const trackedViewRef = useRef<string>('');

  useEffect(() => {
    try {
      window.sessionStorage.setItem(storageKey, JSON.stringify(cart));
    } catch {
      // Ignore storage quota errors inside sandboxed iframes
    }
  }, [cart, storageKey]);

  useEffect(() => {
    if (!shop.id || !shop.isPublished || shop.sections.length === 0) return;
    if (trackedViewRef.current === shop.id) return;
    trackedViewRef.current = shop.id;
    const firstScene = shop.sections[0];
    trackStoreAnalyticsEvent({
      storeId: shop.id,
      event: 'scene_view',
      sceneId: firstScene?.id,
      sceneName: firstScene?.name || shop.name,
    });
  }, [shop.id, shop.isPublished, shop.name, shop.sections]);

  const currencyLabel = formatCurrencyLabel(shop.currency);

  const allProducts = useMemo(
    () =>
      (shop.sections || []).flatMap((sec) =>
        (sec.products || []).map((product) => ({ product, sceneName: sec.name }))
      ),
    [shop.sections]
  );

  const availableCategories = useMemo(() => {
    const set = new Set<string>();
    for (const item of allProducts) {
      const cat = (item.product.category || '').trim();
      if (cat) set.add(cat);
    }
    return Array.from(set);
  }, [allProducts]);

  const filteredSectionsForBundles = useMemo(() => {
    const q = bundleSearch.trim().toLowerCase();
    return (shop.sections || [])
      .map((sec) => ({
        ...sec,
        products: (sec.products || []).filter((p) => {
          const matchesCat =
            selectedCategory === 'ALL' || (p.category || '').trim() === selectedCategory;
          if (!matchesCat) return false;
          if (!q) return true;
          return (
            p.name.toLowerCase().includes(q) ||
            (p.brand || '').toLowerCase().includes(q) ||
            (p.category || '').toLowerCase().includes(q)
          );
        }),
      }))
      .filter((sec) => sec.products.length > 0);
  }, [shop.sections, selectedCategory, bundleSearch]);

  const notifyParentCart = (nextCart: CartItem[]) => {
    if (!embedded || window.parent === window) return;
    const nextTotal = nextCart.reduce((sum, item) => sum + item.price * item.quantity, 0);
    const nextCount = nextCart.reduce((sum, item) => sum + item.quantity, 0);
    window.parent.postMessage(
      {
        type: 'madar:update-cart',
        storeId: shop.id,
        items: nextCart.map(serializeCartItem),
        count: nextCount,
        total: nextTotal,
        currency: shop.currency,
      },
      '*'
    );
  };

  const addToCart = (product: Product) => {
    const qty = Math.max(1, Number(product.selectedQuantity || 1));
    const cartKey = getProductCartKey(product);
    setCheckedOut(false);
    setCart((prev) => {
      const existing = prev.find((p) => (p.cartKey || p.id) === cartKey);
      const next = existing
        ? prev.map((p) =>
            (p.cartKey || p.id) === cartKey
              ? {
                  ...p,
                  price: product.price,
                  compareAtPrice: product.compareAtPrice,
                  sku: product.sku,
                  quantity: Math.min(99, p.quantity + qty),
                }
              : p
          )
        : [...prev, { ...product, quantity: qty, cartKey }];
      notifyParentCart(next);
      return next;
    });

    if (shop.id && shop.isPublished) {
      const parentScene = (shop.sections || []).find((sec) =>
        sec.products.some((p) => p.id === product.id)
      );
      trackStoreAnalyticsEvent({
        storeId: shop.id,
        event: 'add_to_cart',
        sceneId: parentScene?.id,
        sceneName: parentScene?.name,
        productId: product.id,
        productName: product.name,
        sku: product.sku,
        revenue: Number(product.price || 0) * qty,
        quantity: qty,
      });
    }

    if (embedded && window.parent !== window) {
      window.parent.postMessage(
        {
          type: 'madar:add-to-cart',
          storeId: shop.id,
          currency: shop.currency,
          product: serializeCartItem({ ...product, quantity: qty, cartKey }),
        },
        '*'
      );
    }

    setDrawerOpen(false);
    setCartOpen(true);
  };

  const addAllToCart = (products: Product[], scene?: StoreSection) => {
    const valid = products.filter((p) => p.stockStatus !== 'OUT_OF_STOCK');
    if (valid.length === 0) return;

    const pct =
      shop.bundleDiscountPct && shop.bundleDiscountPct > 0 && valid.length >= 2
        ? Math.min(80, Math.round(shop.bundleDiscountPct))
        : 0;

    setCheckedOut(false);
    setCart((prev) => {
      const next = [...prev];
      for (const product of valid) {
        const qty = Math.max(1, Number(product.selectedQuantity || 1));
        const effectivePrice =
          pct > 0 ? Math.round(product.price * (1 - pct / 100) * 100) / 100 : product.price;
        const cartKey = getProductCartKey(product);
        const idx = next.findIndex((p) => (p.cartKey || p.id) === cartKey);
        if (idx >= 0) {
          next[idx] = {
            ...next[idx],
            price: effectivePrice,
            compareAtPrice: pct > 0 ? product.price : product.compareAtPrice,
            sku: product.sku,
            quantity: Math.min(99, next[idx].quantity + qty),
          };
        } else {
          next.push({
            ...product,
            price: effectivePrice,
            compareAtPrice: pct > 0 ? product.price : product.compareAtPrice,
            quantity: qty,
            cartKey,
          });
        }
      }
      notifyParentCart(next);
      return next;
    });

    if (shop.id && shop.isPublished) {
      const bundleRev = valid.reduce((s, p) => {
        const eff = pct > 0 ? p.price * (1 - pct / 100) : p.price;
        return s + eff * Math.max(1, Number(p.selectedQuantity || 1));
      }, 0);
      trackStoreAnalyticsEvent({
        storeId: shop.id,
        event: 'bundle_add',
        sceneId: scene?.id,
        sceneName: scene?.name || shop.name,
        revenue: Math.round(bundleRev * 100) / 100,
        quantity: valid.length,
      });
    }

    if (embedded && window.parent !== window) {
      window.parent.postMessage(
        {
          type: 'madar:add-bundle',
          storeId: shop.id,
          currency: shop.currency,
          bundleDiscountPct: pct,
          products: valid.map((product) => {
            const effectivePrice =
              pct > 0 ? Math.round(product.price * (1 - pct / 100) * 100) / 100 : product.price;
            return serializeCartItem({
              ...product,
              price: effectivePrice,
              compareAtPrice: pct > 0 ? product.price : product.compareAtPrice,
              quantity: Math.max(1, Number(product.selectedQuantity || 1)),
              cartKey: getProductCartKey(product),
            });
          }),
        },
        '*'
      );
    }

    setDrawerOpen(false);
    setCartOpen(true);
  };

  const updateQuantity = (key: string, delta: number) => {
    setCheckedOut(false);
    setCart((prev) => {
      const next = prev
        .map((item) =>
          (item.cartKey || item.id) === key
            ? { ...item, quantity: Math.min(99, item.quantity + delta) }
            : item
        )
        .filter((item) => item.quantity > 0);
      notifyParentCart(next);
      return next;
    });
  };

  const removeFromCart = (key: string) => {
    setCheckedOut(false);
    setCart((prev) => {
      const next = prev.filter((item) => (item.cartKey || item.id) !== key);
      notifyParentCart(next);
      return next;
    });
  };

  const clearCart = () => {
    setCheckedOut(false);
    setCart([]);
    notifyParentCart([]);
  };

  const total = cart.reduce((sum, item) => sum + item.price * item.quantity, 0);
  const totalSavings = cart.reduce((sum, item) => {
    const cap = Number(item.compareAtPrice || 0);
    return cap > item.price ? sum + (cap - item.price) * item.quantity : sum;
  }, 0);
  const count = cart.reduce((sum, item) => sum + item.quantity, 0);
  const embedUrl = `${window.location.origin}/?embed=${encodeURIComponent(shop.id)}&layout=${layoutMode}`;
  const accent = shop.accentColor || '#111111';
  const isLightGallery =
    layoutMode === 'masonry' || layoutMode === 'grid' || layoutMode === 'slider';

  return (
    <div
      dir="rtl"
      className={`min-h-[100dvh] w-full flex flex-col relative ${
        isLightGallery
          ? 'bg-white text-slate-900'
          : 'h-[100dvh] overflow-hidden bg-slate-950 text-white'
      }`}
    >
      {/* Top Bar */}
      <header
        className={`z-50 px-3 sm:px-5 py-2.5 sm:py-3.5 flex items-center justify-between gap-2 sm:gap-4 ${
          isLightGallery
            ? 'bg-white border-b border-slate-200 sticky top-0'
            : 'absolute top-0 left-0 right-0 pointer-events-none'
        }`}
      >
        <div className="flex items-center gap-2 sm:gap-3 pointer-events-auto min-w-0">
          {!embedded && (
            <button
              type="button"
              onClick={onExit}
              className={`min-h-[40px] sm:min-h-0 px-3 py-1.5 sm:px-3.5 sm:py-2 rounded-lg transition-colors inline-flex items-center gap-1.5 text-xs font-bold whitespace-nowrap cursor-pointer shrink-0 ${
                isLightGallery
                  ? 'border border-slate-300 bg-white hover:bg-slate-50 text-slate-900'
                  : 'bg-slate-950/75 backdrop-blur-md border border-white/15 text-white hover:bg-slate-900'
              }`}
            >
              <LogOut size={15} />
              <span className="hidden sm:inline">العودة للوحة التحكم</span>
              <span className="sm:hidden">رجوع</span>
            </button>
          )}

          <div
            className={`px-2.5 sm:px-3.5 py-1.5 sm:py-2 rounded-lg text-xs sm:text-sm font-bold flex items-center gap-1.5 min-w-0 ${
              isLightGallery
                ? 'text-slate-900'
                : 'bg-slate-950/75 backdrop-blur-md border border-white/15 text-white'
            }`}
          >
            <span className="truncate max-w-[120px] sm:max-w-none">{shop.name}</span>
            <span className="hidden sm:inline text-slate-400 font-normal text-xs" aria-hidden="true">
              ·
            </span>
            <span
              className={`hidden sm:inline font-normal text-xs whitespace-nowrap ${
                isLightGallery ? 'text-slate-600' : 'text-slate-300'
              }`}
            >
              {shop.type}
            </span>
          </div>
        </div>

        <div className="flex items-center gap-2 sm:gap-3 pointer-events-auto shrink-0">
          {!embedded && (
            <div
              className={`flex items-center gap-0.5 sm:gap-1 p-1 rounded-lg overflow-x-auto max-w-[54vw] sm:max-w-none [scrollbar-width:none] [&::-webkit-scrollbar]:hidden ${
                isLightGallery
                  ? 'bg-slate-100 border border-slate-200'
                  : 'bg-slate-950/75 backdrop-blur-md border border-white/15'
              }`}
            >
              {(['masonry', 'grid', 'slider', 'spotlight'] as DisplayMode[]).map((mode) => (
                <button
                  key={mode}
                  type="button"
                  onClick={() => setLayoutMode(mode)}
                  className={`px-2 sm:px-2.5 py-1 text-[11px] sm:text-xs font-bold rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    layoutMode === mode
                      ? 'bg-white text-slate-900 shadow-sm'
                      : isLightGallery
                        ? 'text-slate-600 hover:text-slate-900'
                        : 'text-slate-300 hover:text-white'
                  }`}
                >
                  {LAYOUT_LABELS[mode]}
                </button>
              ))}
            </div>
          )}

          {!embedded && (
            <a
              href={embedUrl}
              target="_blank"
              rel="noopener noreferrer"
              aria-label="فتح رابط التضمين"
              className={`min-h-[40px] sm:min-h-0 px-2.5 sm:px-3.5 py-1.5 sm:py-2 rounded-lg transition-colors inline-flex items-center gap-2 text-xs font-semibold whitespace-nowrap shrink-0 ${
                isLightGallery
                  ? 'border border-slate-300 bg-white hover:bg-slate-50 text-slate-800'
                  : 'bg-slate-950/75 backdrop-blur-md border border-white/15 text-white hover:bg-slate-900'
              }`}
            >
              <ExternalLink size={14} />
              <span className="hidden md:inline">فتح رابط التضمين</span>
            </a>
          )}
        </div>
      </header>

      <main className={isLightGallery ? 'flex-1 pb-28' : 'h-full w-full'}>
        <StoreViewer
          sections={shop.sections || []}
          currency={shop.currency}
          accentColor={accent}
          displayMode={layoutMode}
          onAddToCart={addToCart}
          onPinClick={(product, section) => {
            if (shop.id && shop.isPublished) {
              trackStoreAnalyticsEvent({
                storeId: shop.id,
                event: 'pin_click',
                sceneId: section.id,
                sceneName: section.name,
                productId: product.id,
                productName: product.name,
                sku: product.sku,
              });
            }
          }}
          onAddSceneRequest={!embedded ? onExit : undefined}
        />

        {isLightGallery && (shop.sections || []).length > 0 && (
          <section className="max-w-[1600px] mx-auto px-5 pt-10 space-y-6">
            <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 border-t border-line pt-8">
              <div>
                <h2 className="text-lg font-extrabold text-ink">
                  تسوّق مكونات كل مشهد أو المجموعة كاملة
                </h2>
                <p className="text-xs text-ink-muted mt-0.5">
                  اختر المقاس أو الحجم واللون لكل قطعة وأضفها منفردة أو أضف المجموعة دفعة واحدة إلى السلة.
                </p>
              </div>

              {allProducts.length >= 4 && (
                <div className="flex flex-wrap items-center gap-2.5">
                  <div className="relative min-w-[200px]">
                    <Search
                      size={14}
                      className="absolute right-3 top-1/2 -translate-y-1/2 text-ink-subtle"
                    />
                    <input
                      type="text"
                      value={bundleSearch}
                      onChange={(e) => setBundleSearch(e.target.value)}
                      placeholder="ابحث عن قطعة أو علامة..."
                      className="w-full pr-9 pl-3 py-2 bg-surface border border-line rounded-xl text-xs text-ink focus:bg-white focus:border-ink outline-none"
                    />
                  </div>
                  {availableCategories.length > 1 && (
                    <div
                      role="tablist"
                      aria-label="تصفية حسب الفئة"
                      className="flex items-center gap-1 p-1 bg-surface border border-line rounded-xl overflow-x-auto max-w-full"
                    >
                      <button
                        type="button"
                        role="tab"
                        aria-selected={selectedCategory === 'ALL'}
                        onClick={() => setSelectedCategory('ALL')}
                        className={`px-3 py-1.5 text-xs font-semibold rounded-lg whitespace-nowrap cursor-pointer transition-colors ${
                          selectedCategory === 'ALL'
                            ? 'bg-white text-ink shadow-sm'
                            : 'text-ink-muted hover:text-ink'
                        }`}
                      >
                        الكل ({allProducts.length})
                      </button>
                      {availableCategories.map((cat) => (
                        <button
                          key={cat}
                          type="button"
                          role="tab"
                          aria-selected={selectedCategory === cat}
                          onClick={() => setSelectedCategory(cat)}
                          className={`px-3 py-1.5 text-xs font-semibold rounded-lg whitespace-nowrap cursor-pointer transition-colors ${
                            selectedCategory === cat
                              ? 'bg-white text-ink shadow-sm'
                              : 'text-ink-muted hover:text-ink'
                          }`}
                        >
                          {cat}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>

            {filteredSectionsForBundles.length === 0 ? (
              <div className="p-8 text-center border border-line rounded-2xl bg-surface text-xs text-ink-muted space-y-2">
                <p>لا توجد منتجات تطابق التصفية الحالية.</p>
                <button
                  type="button"
                  onClick={() => {
                    setSelectedCategory('ALL');
                    setBundleSearch('');
                  }}
                  className="text-ink font-bold underline cursor-pointer"
                >
                  عرض جميع المنتجات
                </button>
              </div>
            ) : (
              <div className="space-y-6">
                {filteredSectionsForBundles.map((section) => (
                  <SceneBundlePanel
                    key={section.id}
                    sceneName={section.name}
                    products={section.products}
                    currency={shop.currency}
                    accentColor={accent}
                    brandFallback={shop.name}
                    bundleDiscountPct={shop.bundleDiscountPct || 0}
                    onAddToCart={addToCart}
                    onAddAllToCart={(prods) => addAllToCart(prods, section)}
                    compact={section.products.length >= 3}
                  />
                ))}
              </div>
            )}
          </section>
        )}
      </main>

      {/* Spotlight Products Drawer Trigger */}
      {!isLightGallery && allProducts.length > 0 && (
        <div className="fixed bottom-20 left-3 sm:bottom-6 sm:left-24 z-40">
          <button
            type="button"
            onClick={() => {
              setCartOpen(false);
              setDrawerOpen(true);
            }}
            className="min-h-[44px] px-3.5 sm:px-4 py-2.5 rounded-full bg-slate-950/85 hover:bg-slate-900 backdrop-blur-md border border-white/20 text-white text-xs font-bold shadow-2xl inline-flex items-center gap-2 whitespace-nowrap cursor-pointer"
          >
            <LayoutGrid size={16} />
            <span className="hidden sm:inline">كل المنتجات ({allProducts.length})</span>
            <span className="sm:hidden tabular-nums">{allProducts.length}</span>
          </button>
        </div>
      )}

      {/* Spotlight Slide-Over Products Sheet */}
      {!isLightGallery && drawerOpen && (
        <div
          className="fixed inset-0 z-[70] bg-slate-950/60 backdrop-blur-sm flex justify-start"
          onClick={() => setDrawerOpen(false)}
        >
          <aside
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md h-full bg-slate-50 text-slate-900 shadow-2xl flex flex-col overflow-hidden"
          >
            <div className="px-5 py-4 bg-white border-b border-slate-200 flex items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-extrabold text-slate-900">منتجات المتجر</h3>
                <p className="text-[11px] text-slate-500">
                  اختر المقاس واللون والكمية للإضافة الفورية للسلة
                </p>
              </div>
              <button
                type="button"
                onClick={() => setDrawerOpen(false)}
                aria-label="إغلاق القائمة"
                className="p-1.5 text-slate-400 hover:text-slate-700 rounded-lg hover:bg-slate-100 cursor-pointer"
              >
                <X size={18} />
              </button>
            </div>
            <div className="flex-1 overflow-y-auto p-4 space-y-4">
              {allProducts.length > 0 ? (
                (shop.sections || []).map((sec) =>
                  sec.products.length > 0 ? (
                    <SceneBundlePanel
                      key={sec.id}
                      sceneName={sec.name}
                      products={sec.products}
                      currency={shop.currency}
                      accentColor={accent}
                      brandFallback={shop.name}
                      bundleDiscountPct={shop.bundleDiscountPct || 0}
                      onAddToCart={addToCart}
                      onAddAllToCart={(prods) => addAllToCart(prods, sec)}
                    />
                  ) : null
                )
              ) : (
                <div className="p-6 text-center text-xs text-slate-500">
                  لا توجد منتجات مضافة في مشاهد هذا المتجر بعد.
                </div>
              )}
            </div>
          </aside>
        </div>
      )}

      <CartDrawer
        cart={cart}
        count={count}
        total={total}
        totalSavings={totalSavings}
        currencyLabel={currencyLabel}
        accent={accent}
        open={cartOpen}
        checkedOut={checkedOut}
        onOpen={() => setCartOpen(true)}
        onClose={() => setCartOpen(false)}
        onUpdateQty={updateQuantity}
        onRemove={removeFromCart}
        onClear={clearCart}
        onCheckout={() => {
          setCheckedOut(true);
          if (embedded && window.parent !== window) {
            window.parent.postMessage(
              {
                type: 'madar:checkout',
                storeId: shop.id,
                items: cart.map(serializeCartItem),
                count,
                total,
                savings: totalSavings,
                currency: shop.currency,
              },
              '*'
            );
          }
        }}
      />
    </div>
  );
};
