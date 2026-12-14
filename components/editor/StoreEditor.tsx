import React, { useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Check,
  Edit3,
  Eye,
  Link2,
  Loader2,
  Plus,
  Save,
  ShieldAlert,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { DEMO_SHOWCASE_ITEMS } from '../../data/demoScenes';
import {
  analyzeStoreImage,
  autoMatchCatalogProducts,
  dispatchWebhookSync,
  fileToBase64,
  uploadSceneImage,
} from '../../services/geminiService';
import {
  deleteStoreScene,
  sanitizeSceneProduct,
  saveIntegrationConfig,
  saveStoreScene,
  updateStoreMeta,
} from '../../services/storeService';
import type {
  CatalogProduct,
  Product,
  Shop,
  StockStatus,
  StoreIntegrationConfig,
  StoreSection,
} from '../../types';
import { ProductVariantFields } from './ProductVariantFields';
import { ScenePinsList } from './ScenePinsList';

interface StoreEditorProps {
  shop: Shop;
  catalog: CatalogProduct[];
  integrationConfig: StoreIntegrationConfig;
  onShopSaved: (updatedShop: Shop) => void;
  onConfigUpdated: (updatedConfig: StoreIntegrationConfig) => void;
  onOpenPreview?: () => void;
}

export const StoreEditor: React.FC<StoreEditorProps> = ({
  shop,
  catalog,
  integrationConfig,
  onShopSaved,
  onConfigUpdated,
  onOpenPreview,
}) => {
  const [storeName, setStoreName] = useState(shop.name);
  const [storeType, setStoreType] = useState(shop.type);
  const [sections, setSections] = useState<StoreSection[]>(shop.sections || []);
  const [removedSceneIds, setRemovedSceneIds] = useState<string[]>([]);
  const [activeSectionId, setActiveSectionId] = useState<string>(shop.sections[0]?.id || '');

  const [selectedProductId, setSelectedProductId] = useState<string | null>(null);
  const [isAddingMode, setIsAddingMode] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [isAnalyzingNewImage, setIsAnalyzingNewImage] = useState(false);
  const [isAutoMatching, setIsAutoMatching] = useState(false);
  const [showTemplates, setShowTemplates] = useState(false);
  const [notice, setNotice] = useState('');
  const [noticeType, setNoticeType] = useState<'success' | 'error'>('success');

  const editorImageRef = useRef<HTMLDivElement>(null);
  const sectionInputRef = useRef<HTMLInputElement>(null);
  const draggingPinRef = useRef<{
    id: string;
    startX: number;
    startY: number;
    moved: boolean;
    suppressClickUntil: number;
  } | null>(null);

  const activeSection = sections.find((s) => s.id === activeSectionId);
  const activeProducts = activeSection?.products || [];
  const selectedProduct = activeProducts.find((p) => p.id === selectedProductId);

  const persistScenesList = async (nextSections: StoreSection[], removedId?: string) => {
    if (removedId) {
      await deleteStoreScene(shop.id, removedId).catch(() => {});
    }
    const savedScenes: StoreSection[] = [];
    for (let i = 0; i < nextSections.length; i++) {
      const saved = await saveStoreScene(shop.id, shop.ownerId, {
        ...nextSections[i],
        orderIndex: i,
      });
      savedScenes.push(saved);
    }
    const totalProducts = savedScenes.reduce((acc, s) => acc + s.products.length, 0);
    const coverImageUrl = savedScenes[0]?.image || shop.coverImage;
    await updateStoreMeta(shop.id, {
      name: storeName,
      type: storeType,
      platform: shop.platform,
      storeDomain: shop.storeDomain,
      currency: shop.currency,
      accentColor: shop.accentColor,
      displayMode: shop.displayMode,
      bundleDiscountPct: shop.bundleDiscountPct,
      coverImageUrl,
      isPublished: shop.isPublished,
      sceneCount: savedScenes.length,
      productCount: totalProducts,
    });
    const updatedShop: Shop = {
      ...shop,
      name: storeName,
      type: storeType,
      coverImage: coverImageUrl,
      sceneCount: savedScenes.length,
      productCount: totalProducts,
      sections: savedScenes,
    };
    onShopSaved(updatedShop);
    return savedScenes;
  };

  const handleAddSectionFromFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    try {
      setIsAnalyzingNewImage(true);
      setNotice('');
      setNoticeType('success');
      const base64 = await fileToBase64(file);
      // Run ethical content moderation & product extraction BEFORE persisting the image
      const analysis = await analyzeStoreImage(base64, { currency: shop.currency, storeType });
      const imageUrl = await uploadSceneImage(base64);

      const newSection: StoreSection = {
        id: `sec_${Date.now()}`,
        name: `مشهد ${sections.length + 1}`,
        summary: analysis.summary,
        image: imageUrl,
        orderIndex: sections.length,
        products: analysis.products.map((p, idx) => sanitizeSceneProduct(p, idx)),
      };

      const nextSections = [...sections, newSection];
      const savedScenes = await persistScenesList(nextSections);
      setSections(savedScenes);
      setActiveSectionId(newSection.id);
      setSelectedProductId(newSection.products[0]?.id || null);
      setNoticeType('success');
      setNotice(`تم فحص الصورة وحفظها تلقائياً مع ${newSection.products.length} منتجات.`);
    } catch (err) {
      setNoticeType('error');
      setNotice(err instanceof Error ? err.message : 'فشل تحليل الصورة، يرجى المحاولة مرة أخرى.');
    } finally {
      setIsAnalyzingNewImage(false);
    }
  };

  const handleAddFromTemplate = async (demoId: string) => {
    const template = DEMO_SHOWCASE_ITEMS.find((d) => d.id === demoId);
    if (!template) return;
    const now = Date.now();
    const cloned: StoreSection = {
      ...template.section,
      id: `sec_${now}`,
      orderIndex: sections.length,
      products: template.section.products.map((p, idx) =>
        sanitizeSceneProduct({ ...p, id: `prod_${now}_${idx}` }, idx)
      ),
    };
    const nextSections = [...sections, cloned];
    setSections(nextSections);
    setActiveSectionId(cloned.id);
    setSelectedProductId(cloned.products[0]?.id || null);
    setShowTemplates(false);
    try {
      setIsSaving(true);
      const savedScenes = await persistScenesList(nextSections);
      setSections(savedScenes);
      setNotice('تمت إضافة القالب وحفظه تلقائياً.');
    } catch (err) {
      setNotice(err instanceof Error ? err.message : 'تعذر حفظ القالب تلقائياً.');
    } finally {
      setIsSaving(false);
    }
  };

  const updateActiveSection = (updates: Partial<StoreSection>) => {
    setSections((prev) =>
      prev.map((s) => (s.id === activeSectionId ? { ...s, ...updates } : s))
    );
  };

  const handleDeleteActiveSection = async () => {
    if (!activeSection) return;
    const deletedId = activeSection.id;
    const remaining = sections.filter((s) => s.id !== deletedId);
    setSections(remaining);
    setActiveSectionId(remaining[0]?.id || '');
    setSelectedProductId(null);
    try {
      setIsSaving(true);
      await persistScenesList(remaining, deletedId);
      setRemovedSceneIds((prev) => prev.filter((id) => id !== deletedId));
      setNotice('تم حذف المشهد ومزامنة المتجر.');
    } catch {
      setRemovedSceneIds((prev) => [...prev, deletedId]);
    } finally {
      setIsSaving(false);
    }
  };

  const handleMoveActiveSection = (delta: -1 | 1) => {
    const idx = sections.findIndex((s) => s.id === activeSectionId);
    if (idx < 0) return;
    const targetIdx = idx + delta;
    if (targetIdx < 0 || targetIdx >= sections.length) return;
    const copy = [...sections];
    const [moved] = copy.splice(idx, 1);
    copy.splice(targetIdx, 0, moved);
    setSections(copy.map((s, orderIndex) => ({ ...s, orderIndex })));
  };

  const handleCanvasClick = (e: React.MouseEvent) => {
    if (draggingPinRef.current && performance.now() < draggingPinRef.current.suppressClickUntil) {
      return;
    }
    if (!editorImageRef.current || !activeSection) return;
    const rect = editorImageRef.current.getBoundingClientRect();
    const x = Math.min(95, Math.max(5, Math.round(((e.clientX - rect.left) / rect.width) * 1000) / 10));
    const y = Math.min(95, Math.max(5, Math.round(((e.clientY - rect.top) / rect.height) * 1000) / 10));

    if (isAddingMode) {
      const newProduct = sanitizeSceneProduct({
        id: `manual_${Date.now()}`,
        name: 'منتج جديد',
        description: '',
        price: 0,
        unit: 'قطعة',
        unitValue: 1,
        category: 'عام',
        confidence: 1,
        stockStatus: 'IN_STOCK',
        x,
        y,
      });
      updateActiveSection({ products: [...activeProducts, newProduct] });
      setSelectedProductId(newProduct.id);
      setIsAddingMode(false);
    } else if (selectedProductId) {
      updateActiveSection({
        products: activeProducts.map((p) => (p.id === selectedProductId ? { ...p, x, y } : p)),
      });
    }
  };

  const updateProductDetails = (id: string, updates: Partial<Product>) => {
    updateActiveSection({
      products: activeProducts.map((p) => (p.id === id ? { ...p, ...updates } : p)),
    });
  };

  const handleLinkCatalogItem = (catalogId: string) => {
    if (!selectedProductId) return;
    const item = catalog.find((c) => c.id === catalogId);
    if (!item) return;
    updateProductDetails(selectedProductId, {
      name: item.name,
      price: item.price,
      sku: item.sku,
      externalProductId: item.externalProductId,
      productUrl: item.productUrl,
      category: item.category,
      stockStatus: item.stockStatus,
    });
  };

  const handleAutoMatchCatalog = async () => {
    if (!activeSection || activeProducts.length === 0 || catalog.length === 0) return;
    setIsAutoMatching(true);
    setNotice('');
    setNoticeType('success');
    try {
      const matches = await autoMatchCatalogProducts(activeProducts, catalog);
      if (matches.length === 0) {
        setNoticeType('success');
        setNotice(
          'لم يعثر الذكاء الاصطناعي على تطابق مؤكد مع الكتالوج الحالي؛ يمكنك الربط يدوياً من القائمة أو إضافة منتجات أكثر للكتالوج.'
        );
        return;
      }
      const catalogMap = new Map(catalog.map((c) => [c.id, c]));
      const matchMap = new Map(matches.map((m) => [m.productId, m]));
      let appliedCount = 0;

      const updatedProducts = activeProducts.map((p) => {
        const m = matchMap.get(p.id);
        const cat = m ? catalogMap.get(m.catalogId) : undefined;
        if (!cat) return p;
        appliedCount += 1;
        return {
          ...p,
          name: cat.name,
          price: cat.price,
          sku: cat.sku,
          externalProductId: cat.externalProductId,
          productUrl: cat.productUrl,
          category: cat.category,
          stockStatus: cat.stockStatus,
        };
      });

      updateActiveSection({ products: updatedProducts });
      setNoticeType('success');
      setNotice(
        `تمت مطابقة ${appliedCount} من أصل ${activeProducts.length} منتجات مع كتالوج متجرك تلقائياً — اضغط «حفظ ومزامنة» لتثبيت الربط.`
      );
    } catch (err) {
      setNoticeType('error');
      setNotice(err instanceof Error ? err.message : 'تعذر إتمام المطابقة الذكية.');
    } finally {
      setIsAutoMatching(false);
    }
  };

  const handleDeleteProduct = (id: string) => {
    updateActiveSection({
      products: activeProducts.filter((p) => p.id !== id),
    });
    if (selectedProductId === id) setSelectedProductId(null);
  };

  const handleSaveAll = async () => {
    setIsSaving(true);
    setNotice('');
    try {
      for (const oldId of removedSceneIds) {
        await deleteStoreScene(shop.id, oldId).catch(() => {});
      }

      const savedScenes: StoreSection[] = [];
      for (let i = 0; i < sections.length; i++) {
        const saved = await saveStoreScene(shop.id, shop.ownerId, {
          ...sections[i],
          orderIndex: i,
        });
        savedScenes.push(saved);
      }

      const totalProducts = savedScenes.reduce((acc, s) => acc + s.products.length, 0);
      const coverImageUrl = savedScenes[0]?.image || shop.coverImage;

      await updateStoreMeta(shop.id, {
        name: storeName,
        type: storeType,
        platform: shop.platform,
        storeDomain: shop.storeDomain,
        currency: shop.currency,
        accentColor: shop.accentColor,
        displayMode: shop.displayMode,
        bundleDiscountPct: shop.bundleDiscountPct,
        coverImageUrl,
        isPublished: shop.isPublished,
        sceneCount: savedScenes.length,
        productCount: totalProducts,
      });

      const updatedShop: Shop = {
        ...shop,
        name: storeName,
        type: storeType,
        coverImage: coverImageUrl,
        sceneCount: savedScenes.length,
        productCount: totalProducts,
        sections: savedScenes,
      };
      onShopSaved(updatedShop);
      setRemovedSceneIds([]);

      if (integrationConfig.autoSyncOnSave && integrationConfig.webhookUrl) {
        try {
          const res = await dispatchWebhookSync({
            storeId: updatedShop.id,
            webhookUrl: integrationConfig.webhookUrl,
            webhookSecret: integrationConfig.webhookSecret,
            event: 'store.synced',
            payload: {
              storeId: updatedShop.id,
              name: updatedShop.name,
              scenes: savedScenes,
            },
          });
          const status = `${res.statusCode} · ${res.latencyMs}ms`;
          await saveIntegrationConfig(shop.id, shop.ownerId, {
            ...integrationConfig,
            lastSyncAt: res.timestamp,
            lastSyncStatus: status,
          });
          onConfigUpdated({
            ...integrationConfig,
            lastSyncAt: res.timestamp,
            lastSyncStatus: status,
          });
        } catch {
          // Keep save successful even if external webhook endpoint is unreachable
        }
      }

      setNotice('تم حفظ جميع المشاهد والنقاط ومزامنتها في السحابة.');
    } catch (err) {
      setNotice(err instanceof Error ? err.message : 'تعذر حفظ التغييرات.');
    } finally {
      setIsSaving(false);
    }
  };

  if (isAnalyzingNewImage) {
    return (
      <div className="bg-white border border-line rounded-2xl p-16 flex flex-col items-center justify-center text-center gap-3">
        <Loader2 className="w-10 h-10 text-ink animate-spin" />
        <h3 className="text-lg font-bold text-ink">جاري فحص الصورة وتحديد إحداثيات المنتجات...</h3>
        <p className="text-xs text-ink-muted">
          يتم التحقق من التزام الصورة وتحليل مواقع العناصر بالذكاء الاصطناعي
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      {/* Top Toolbar */}
      <div className="bg-white border border-line rounded-2xl px-5 py-4 flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="w-9 h-9 rounded-xl bg-surface border border-line text-ink flex items-center justify-center">
            <Edit3 size={18} />
          </div>
          <div>
            <h2 className="text-base font-extrabold text-ink">محرر المشاهد والنقاط التفاعلية</h2>
            <p className="text-xs text-ink-muted">
              ارفع صورة جديدة أو انقر على الصورة لإضافة نقطة منتج أو تحريكها
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2.5 flex-wrap">
          {catalog.length > 0 && activeProducts.length > 0 && (
            <button
              type="button"
              disabled={isAutoMatching || isSaving}
              onClick={handleAutoMatchCatalog}
              className="px-3.5 py-2 border border-line-strong hover:border-ink hover:bg-surface text-ink rounded-xl text-xs font-bold inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer disabled:opacity-50 transition-colors"
            >
              {isAutoMatching ? <Loader2 size={14} className="animate-spin" /> : <Link2 size={14} />}
              <span>مطابقة ذكية مع الكتالوج</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => setShowTemplates(!showTemplates)}
            className="px-3.5 py-2 border border-line hover:border-ink hover:bg-surface text-ink-soft rounded-xl text-xs font-bold inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer transition-colors"
          >
            <Sparkles size={14} />
            <span>قالب جاهز</span>
          </button>

          <button
            type="button"
            onClick={() => sectionInputRef.current?.click()}
            className="px-3.5 py-2 border border-line hover:border-ink hover:bg-surface text-ink-soft rounded-xl text-xs font-bold inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer transition-colors"
          >
            <Plus size={14} />
            <span>رفع صورة + مسح AI</span>
          </button>

          <button
            type="button"
            disabled={isSaving}
            onClick={handleSaveAll}
            className="px-5 py-2 bg-ink hover:bg-ink-soft text-white rounded-xl text-xs font-bold inline-flex items-center gap-1.5 disabled:opacity-50 whitespace-nowrap cursor-pointer transition-colors"
          >
            {isSaving ? <Loader2 size={14} className="animate-spin" /> : <Save size={14} />}
            <span>حفظ ومزامنة</span>
          </button>

          {onOpenPreview && (
            <button
              type="button"
              disabled={isSaving}
              onClick={async () => {
                await handleSaveAll();
                onOpenPreview();
              }}
              className="px-4 py-2 border border-line-strong hover:border-ink hover:bg-surface text-ink rounded-xl text-xs font-bold inline-flex items-center gap-1.5 disabled:opacity-50 whitespace-nowrap cursor-pointer transition-colors"
            >
              <Eye size={14} />
              <span>حفظ ومعاينة</span>
            </button>
          )}

          <input
            type="file"
            ref={sectionInputRef}
            onChange={handleAddSectionFromFile}
            accept="image/*"
            className="hidden"
          />
        </div>
      </div>

      {notice && (
        <div
          className={`p-3.5 rounded-xl text-xs font-semibold flex items-start gap-2.5 border ${
            noticeType === 'error'
              ? 'bg-red-50 border-red-200 text-red-900'
              : 'bg-surface border-line-strong text-ink'
          }`}
        >
          {noticeType === 'error' ? (
            <ShieldAlert size={16} className="shrink-0 mt-0.5 text-red-600" />
          ) : (
            <Check size={15} className="shrink-0 mt-0.5 text-ink" />
          )}
          <span className="leading-relaxed">{notice}</span>
        </div>
      )}

      {showTemplates && (
        <div className="bg-white border border-line rounded-2xl p-4 space-y-3">
          <div className="text-xs font-bold text-ink-soft">اختر مشهداً تجريبياً لإضافته فوراً:</div>
          <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
            {DEMO_SHOWCASE_ITEMS.map((demo) => (
              <button
                key={demo.id}
                type="button"
                onClick={() => handleAddFromTemplate(demo.id)}
                className="text-right border border-line hover:border-ink rounded-xl overflow-hidden bg-surface transition-colors cursor-pointer"
              >
                <img
                  src={demo.section.image}
                  alt={demo.label}
                  referrerPolicy="no-referrer"
                  className="w-full h-24 object-cover"
                />
                <div className="p-2.5">
                  <div className="text-xs font-bold text-ink">{demo.label}</div>
                  <div className="text-[11px] text-ink-muted">{demo.section.products.length} نقاط</div>
                </div>
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Main Editor Split */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* Canvas Area */}
        <div className="lg:col-span-8 bg-white border border-line rounded-2xl overflow-hidden">
          <div className="px-4 py-2.5 border-b border-line bg-surface flex items-center gap-2 overflow-x-auto">
            {sections.map((section) => (
              <button
                key={section.id}
                type="button"
                onClick={() => {
                  setActiveSectionId(section.id);
                  setSelectedProductId(null);
                }}
                className={`flex items-center gap-2 px-3 py-1.5 rounded-lg border text-xs font-bold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  activeSectionId === section.id
                    ? 'bg-ink border-ink text-white'
                    : 'bg-white border-line text-ink-soft hover:border-ink'
                }`}
              >
                <span>{section.name}</span>
                <span className="opacity-75 tabular-nums">({section.products.length})</span>
              </button>
            ))}
            {sections.length === 0 && (
              <span className="text-xs text-ink-muted">لا توجد مشاهد بعد</span>
            )}
          </div>

          <div className="p-4 bg-ink flex items-center justify-center min-h-[420px]">
            {activeSection ? (
              <div
                ref={editorImageRef}
                onClick={handleCanvasClick}
                className={`relative inline-block max-w-full rounded-lg overflow-hidden cursor-crosshair border-2 ${
                  isAddingMode ? 'border-emerald-500' : 'border-white/20'
                }`}
              >
                <img
                  src={activeSection.image}
                  alt={activeSection.name}
                  draggable={false}
                  referrerPolicy="no-referrer"
                  className="max-h-[520px] w-auto object-contain block select-none"
                />

                {activeProducts.map((product) => (
                  <button
                    key={product.id}
                    type="button"
                    onPointerDown={(e) => {
                      e.stopPropagation();
                      e.currentTarget.setPointerCapture(e.pointerId);
                      draggingPinRef.current = {
                        id: product.id,
                        startX: e.clientX,
                        startY: e.clientY,
                        moved: false,
                        suppressClickUntil: 0,
                      };
                      setSelectedProductId(product.id);
                      setIsAddingMode(false);
                    }}
                    onPointerMove={(e) => {
                      const d = draggingPinRef.current;
                      if (!d || d.id !== product.id || !editorImageRef.current) return;
                      if (!d.moved && Math.hypot(e.clientX - d.startX, e.clientY - d.startY) > 4) {
                        d.moved = true;
                      }
                      if (!d.moved) return;
                      const rect = editorImageRef.current.getBoundingClientRect();
                      const nx = Math.min(95, Math.max(5, Math.round(((e.clientX - rect.left) / rect.width) * 1000) / 10));
                      const ny = Math.min(95, Math.max(5, Math.round(((e.clientY - rect.top) / rect.height) * 1000) / 10));
                      updateActiveSection({
                        products: activeProducts.map((p) =>
                          p.id === product.id ? { ...p, x: nx, y: ny } : p
                        ),
                      });
                    }}
                    onPointerUp={(e) => {
                      const d = draggingPinRef.current;
                      if (d && d.id === product.id) {
                        if (d.moved) {
                          d.suppressClickUntil = performance.now() + 250;
                        }
                        d.moved = false;
                        d.id = '';
                      }
                      if (e.currentTarget.hasPointerCapture(e.pointerId)) {
                        e.currentTarget.releasePointerCapture(e.pointerId);
                      }
                    }}
                    onPointerCancel={() => {
                      if (draggingPinRef.current) {
                        draggingPinRef.current.moved = false;
                        draggingPinRef.current.id = '';
                      }
                    }}
                    onClick={(e) => {
                      e.stopPropagation();
                      setSelectedProductId(product.id);
                      setIsAddingMode(false);
                    }}
                    title={`${product.name} — اسحب لتحريك النقطة`}
                    className={`absolute w-7 h-7 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-white flex items-center justify-center shadow-lg transition-transform touch-none ${
                      selectedProductId === product.id
                        ? 'bg-ink scale-125 ring-4 ring-white/50 z-20 cursor-grabbing'
                        : product.stockStatus === 'OUT_OF_STOCK'
                          ? 'bg-red-600 z-10 cursor-grab'
                          : 'bg-ink/90 hover:scale-110 z-10 cursor-grab'
                    }`}
                    style={{ left: `${product.x}%`, top: `${product.y}%` }}
                  >
                    <span className="w-2 h-2 bg-white rounded-full" />
                  </button>
                ))}
              </div>
            ) : (
              <div className="text-center space-y-3 py-12">
                <p className="text-sm text-white/80">ابدأ برفع صورة لرف متجرك أو اختر قالباً جاهزاً</p>
                <button
                  type="button"
                  onClick={() => sectionInputRef.current?.click()}
                  className="px-4 py-2 bg-white hover:bg-surface text-ink rounded-xl text-xs font-bold cursor-pointer"
                >
                  رفع أول صورة
                </button>
              </div>
            )}
          </div>
        </div>

        {/* Right Inspector Panel */}
        <div className="lg:col-span-4 bg-white border border-line rounded-2xl p-5 space-y-5 lg:max-h-[calc(100vh-8rem)] lg:overflow-y-auto lg:sticky lg:top-4">
          <div className="space-y-3 border-b border-line pb-4">
            <div className="text-xs font-bold text-ink-muted">بيانات المتجر</div>
            <input
              type="text"
              value={storeName}
              onChange={(e) => setStoreName(e.target.value)}
              placeholder="اسم المتجر"
              className="w-full bg-surface border border-line rounded-xl px-3 py-2 text-xs text-ink focus:bg-white focus:border-ink outline-none"
            />
            <input
              type="text"
              value={storeType}
              onChange={(e) => setStoreType(e.target.value)}
              placeholder="النشاط (أثاث، إلكترونيات، عطور، مستلزمات رجالية...)"
              className="w-full bg-surface border border-line rounded-xl px-3 py-2 text-xs text-ink focus:bg-white focus:border-ink outline-none"
            />
          </div>

          {activeSection && (
            <div className="space-y-2.5 border-b border-line pb-4">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-bold text-ink-muted">المشهد النشط</span>
                <div className="flex items-center gap-2">
                  {sections.length > 1 && (
                    <div className="inline-flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => handleMoveActiveSection(-1)}
                        disabled={sections[0]?.id === activeSection.id}
                        title="تقديم المشهد"
                        aria-label="تقديم المشهد"
                        className="p-1 border border-line rounded-md text-ink-muted hover:text-ink hover:border-ink disabled:opacity-35 cursor-pointer"
                      >
                        <ArrowRight size={12} />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleMoveActiveSection(1)}
                        disabled={sections[sections.length - 1]?.id === activeSection.id}
                        title="تأخير المشهد"
                        aria-label="تأخير المشهد"
                        className="p-1 border border-line rounded-md text-ink-muted hover:text-ink hover:border-ink disabled:opacity-35 cursor-pointer"
                      >
                        <ArrowLeft size={12} />
                      </button>
                    </div>
                  )}
                  <button
                    type="button"
                    onClick={handleDeleteActiveSection}
                    className="text-xs text-red-600 hover:underline inline-flex items-center gap-1 cursor-pointer"
                  >
                    <Trash2 size={12} />
                    <span>حذف</span>
                  </button>
                </div>
              </div>
              <input
                type="text"
                value={activeSection.name}
                onChange={(e) => updateActiveSection({ name: e.target.value })}
                placeholder="اسم المشهد"
                className="w-full bg-surface border border-line rounded-xl px-3 py-2 text-xs text-ink focus:bg-white focus:border-ink outline-none"
              />
              <button
                type="button"
                onClick={() => {
                  setIsAddingMode(!isAddingMode);
                  setSelectedProductId(null);
                }}
                className={`w-full py-2 px-3 rounded-xl border text-xs font-bold flex items-center justify-center gap-1.5 transition-colors cursor-pointer ${
                  isAddingMode
                    ? 'bg-emerald-600 border-emerald-600 text-white'
                    : 'bg-surface border-line-strong text-ink hover:border-ink'
                }`}
              >
                <Plus size={14} />
                <span>{isAddingMode ? 'انقر على الصورة لوضع النقطة' : 'إضافة نقطة منتج يدوياً'}</span>
              </button>
              <p className="text-[11px] text-ink-subtle leading-relaxed">
                اسحب أي نقطة على الصورة بالماوس أو الإصبع لتعديل موقعها مباشرة.
              </p>
            </div>
          )}

          {selectedProduct ? (
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-ink">تعديل النقطة المحددة</span>
                <span className="text-[11px] font-mono-code text-ink-muted tabular-nums">
                  {selectedProduct.x.toFixed(0)}%, {selectedProduct.y.toFixed(0)}%
                </span>
              </div>

              {catalog.length > 0 && (
                <div className="p-2.5 bg-surface border border-line rounded-xl space-y-1.5">
                  <label className="text-[11px] font-semibold text-ink-soft flex items-center gap-1">
                    <Link2 size={12} />
                    <span>ربط سريع من الكتالوج المستورد</span>
                  </label>
                  <select
                    defaultValue=""
                    onChange={(e) => {
                      if (e.target.value) handleLinkCatalogItem(e.target.value);
                    }}
                    className="w-full border border-line-strong rounded-lg px-2 py-1.5 text-xs bg-white text-ink focus:border-ink outline-none"
                  >
                    <option value="">اختر منتجاً لملء البيانات تلقائياً...</option>
                    {catalog.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name} ({c.sku || c.price})
                      </option>
                    ))}
                  </select>
                </div>
              )}

              <input
                type="text"
                value={selectedProduct.name}
                onChange={(e) => updateProductDetails(selectedProduct.id, { name: e.target.value })}
                placeholder="اسم المنتج"
                className="w-full bg-surface border border-line rounded-xl px-3 py-2 text-xs text-ink focus:bg-white focus:border-ink outline-none"
              />

              <ProductVariantFields
                product={selectedProduct}
                currency={shop.currency}
                onChange={(updates) => updateProductDetails(selectedProduct.id, updates)}
              />

              <div className="grid grid-cols-2 gap-2">
                <input
                  type="text"
                  dir="ltr"
                  value={selectedProduct.sku}
                  onChange={(e) => updateProductDetails(selectedProduct.id, { sku: e.target.value })}
                  placeholder="SKU"
                  className="w-full bg-surface border border-line rounded-xl px-3 py-2 text-xs font-mono-code text-ink focus:bg-white focus:border-ink outline-none"
                />
                <input
                  type="text"
                  dir="ltr"
                  value={selectedProduct.externalProductId}
                  onChange={(e) =>
                    updateProductDetails(selectedProduct.id, { externalProductId: e.target.value })
                  }
                  placeholder="Variant / External ID"
                  className="w-full bg-surface border border-line rounded-xl px-3 py-2 text-xs font-mono-code text-ink focus:bg-white focus:border-ink outline-none"
                />
              </div>

              <input
                type="url"
                dir="ltr"
                value={selectedProduct.productUrl}
                onChange={(e) =>
                  updateProductDetails(selectedProduct.id, { productUrl: e.target.value })
                }
                placeholder="https://yourstore.com/product-url"
                className="w-full bg-surface border border-line rounded-xl px-3 py-2 text-xs font-mono-code text-ink focus:bg-white focus:border-ink outline-none"
              />

              <div className="grid grid-cols-3 gap-1.5">
                {(['IN_STOCK', 'LOW_STOCK', 'OUT_OF_STOCK'] as StockStatus[]).map((status) => (
                  <button
                    key={status}
                    type="button"
                    onClick={() => updateProductDetails(selectedProduct.id, { stockStatus: status })}
                    className={`py-1.5 rounded-lg border text-[11px] font-semibold transition-colors cursor-pointer ${
                      selectedProduct.stockStatus === status
                        ? 'bg-ink border-ink text-white'
                        : 'bg-surface border-line text-ink-muted hover:border-ink'
                    }`}
                  >
                    {status === 'IN_STOCK' ? 'متوفر' : status === 'LOW_STOCK' ? 'محدود' : 'نافذ'}
                  </button>
                ))}
              </div>

              <button
                type="button"
                onClick={() => handleDeleteProduct(selectedProduct.id)}
                className="w-full py-2 border border-red-200 bg-red-50 hover:bg-red-100 text-red-700 rounded-xl text-xs font-bold cursor-pointer"
              >
                حذف هذه النقطة
              </button>
            </div>
          ) : (
            <ScenePinsList
              products={activeProducts}
              currency={shop.currency}
              onSelect={(productId) => {
                setSelectedProductId(productId);
                setIsAddingMode(false);
              }}
            />
          )}
        </div>
      </div>
    </div>
  );
};