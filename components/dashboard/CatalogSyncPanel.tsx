import React, { useRef, useState } from 'react';
import {
  FileSpreadsheet,
  FolderUp,
  Globe,
  Loader2,
  Plus,
  Search,
  Trash2,
  Upload,
} from 'lucide-react';
import type { CatalogProduct, CurrencyCode, StockStatus } from '../../types';
import { importCatalogFromUrl } from '../../services/geminiService';
import { deleteCatalogProduct, upsertCatalogProduct } from '../../services/storeService';

interface CatalogSyncPanelProps {
  storeId: string;
  ownerId: string;
  currency: CurrencyCode;
  storeDomain?: string;
  catalog: CatalogProduct[];
  onCatalogChange: (items: CatalogProduct[]) => void;
}

const SAMPLE_CSV = `name,price,sku,externalProductId,productUrl,category,stockStatus
كنبة بوكلية ثلاثية,4200,SOFA-BCL-301,8842101,https://example.com/products/sofa,أثاث,IN_STOCK
مصباح أرضي نحاسي,890,LMP-ARC-114,8842102,https://example.com/products/lamp,إضاءة,IN_STOCK
طاولة قهوة ترافرتين,1650,TBL-TRV-209,8842103,https://example.com/products/table,طاولات,LOW_STOCK`;

const parseCsvRows = (input: string): string[][] => {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let inQuotes = false;
  const text = input.replace(/^\uFEFF/, '');

  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (inQuotes) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          cell += '"';
          i += 1;
        } else {
          inQuotes = false;
        }
      } else {
        cell += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      row.push(cell.trim());
      cell = '';
    } else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && text[i + 1] === '\n') i += 1;
      row.push(cell.trim());
      if (row.some((c) => c.length > 0)) rows.push(row);
      row = [];
      cell = '';
    } else {
      cell += ch;
    }
  }
  if (cell.length > 0 || row.length > 0) {
    row.push(cell.trim());
    if (row.some((c) => c.length > 0)) rows.push(row);
  }
  return rows;
};

export const CatalogSyncPanel: React.FC<CatalogSyncPanelProps> = ({
  storeId,
  ownerId,
  currency,
  storeDomain = '',
  catalog,
  onCatalogChange,
}) => {
  const [search, setSearch] = useState('');
  const [name, setName] = useState('');
  const [price, setPrice] = useState('');
  const [sku, setSku] = useState('');
  const [externalProductId, setExternalProductId] = useState('');
  const [productUrl, setProductUrl] = useState('');
  const [category, setCategory] = useState('عام');
  const [stockStatus, setStockStatus] = useState<StockStatus>('IN_STOCK');

  const [syncUrl, setSyncUrl] = useState(storeDomain);
  const [isSyncingUrl, setIsSyncingUrl] = useState(false);

  const [bulkText, setBulkText] = useState('');
  const [showBulkModal, setShowBulkModal] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [feedback, setFeedback] = useState('');
  const [isErrorFeedback, setIsErrorFeedback] = useState(false);

  const fileInputRef = useRef<HTMLInputElement>(null);

  const mergeBatchIntoCatalog = async (
    rows: Array<Omit<CatalogProduct, 'id' | 'storeId' | 'ownerId'>>
  ): Promise<{ savedCount: number; nextCatalog: CatalogProduct[] }> => {
    const nextMap = new Map<string, CatalogProduct>(catalog.map((c) => [c.id, c]));
    let savedCount = 0;

    for (const row of rows.slice(0, 60)) {
      if (!row.name.trim()) continue;
      const existing = Array.from(nextMap.values()).find(
        (c) =>
          (row.sku && c.sku && c.sku.toLowerCase() === row.sku.toLowerCase()) ||
          (row.externalProductId &&
            c.externalProductId &&
            c.externalProductId === row.externalProductId)
      );
      const saved = await upsertCatalogProduct(storeId, ownerId, {
        ...(existing ? { id: existing.id } : {}),
        ...row,
      });
      nextMap.set(saved.id, saved);
      savedCount += 1;
    }

    const nextCatalog = Array.from(nextMap.values());
    onCatalogChange(nextCatalog);
    return { savedCount, nextCatalog };
  };

  const handleAddSingle = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    setIsSubmitting(true);
    setFeedback('');
    setIsErrorFeedback(false);
    try {
      const saved = await upsertCatalogProduct(storeId, ownerId, {
        name: name.trim(),
        price: Number(price) || 0,
        sku: sku.trim(),
        externalProductId: externalProductId.trim(),
        productUrl: productUrl.trim(),
        category: category.trim() || 'عام',
        stockStatus,
      });
      onCatalogChange([saved, ...catalog]);
      setName('');
      setPrice('');
      setSku('');
      setExternalProductId('');
      setProductUrl('');
      setFeedback('تم حفظ المنتج في الكتالوج بنجاح.');
    } catch (err) {
      setIsErrorFeedback(true);
      setFeedback(err instanceof Error ? err.message : 'تعذر حفظ المنتج.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const parseAndImportText = async (rawInput: string) => {
    const raw = rawInput.trim();
    if (!raw) return;
    setIsSubmitting(true);
    setFeedback('');
    setIsErrorFeedback(false);

    try {
      const parsedRows: Array<Omit<CatalogProduct, 'id' | 'storeId' | 'ownerId'>> = [];

      if (raw.startsWith('[') || raw.startsWith('{')) {
        const json = JSON.parse(raw);
        const arr = Array.isArray(json)
          ? json
          : Array.isArray(json.products)
            ? json.products
            : [];
        for (const item of arr) {
          if (!item || typeof item !== 'object') continue;
          const row = item as Record<string, unknown>;
          const rowName = String(row.name || row.title || '').trim();
          if (!rowName) continue;
          const variants = Array.isArray(row.variants) ? row.variants : [];
          const v0 =
            variants[0] && typeof variants[0] === 'object'
              ? (variants[0] as Record<string, unknown>)
              : null;
          parsedRows.push({
            name: rowName,
            price: Number(v0?.price ?? row.price ?? 0) || 0,
            sku: String(v0?.sku ?? row.sku ?? '').trim(),
            externalProductId: String(
              v0?.id ?? row.externalProductId ?? row.variant_id ?? row.id ?? ''
            ).trim(),
            productUrl: String(row.productUrl || row.url || row.permalink || '').trim(),
            category: String(row.category || row.product_type || 'عام').trim() || 'عام',
            stockStatus:
              row.stockStatus === 'LOW_STOCK' || row.stockStatus === 'OUT_OF_STOCK'
                ? row.stockStatus
                : 'IN_STOCK',
          });
        }
      } else {
        const matrix = parseCsvRows(raw);
        if (matrix.length >= 2) {
          const headers = matrix[0].map((h) => h.trim().toLowerCase());
          const getCol = (cols: string[], keys: string[]) => {
            for (const key of keys) {
              const idx = headers.indexOf(key.toLowerCase());
              if (idx >= 0 && cols[idx]) return cols[idx];
            }
            return '';
          };
          for (let i = 1; i < matrix.length; i++) {
            const cols = matrix[i];
            const rowName =
              getCol(cols, ['name', 'title', 'اسم المنتج', 'المنتج']) || cols[0] || '';
            if (!rowName) continue;
            const rawStock = getCol(cols, ['stockstatus', 'stock_status', 'التوفر']).toUpperCase();
            const invQtyRaw = getCol(cols, ['variant inventory qty', 'stock', 'quantity']);
            const invQty = invQtyRaw ? Number(invQtyRaw) : NaN;
            let stock: StockStatus = 'IN_STOCK';
            if (rawStock === 'LOW_STOCK' || rawStock === 'OUT_OF_STOCK') {
              stock = rawStock;
            } else if (!Number.isNaN(invQty)) {
              stock = invQty <= 0 ? 'OUT_OF_STOCK' : invQty <= 3 ? 'LOW_STOCK' : 'IN_STOCK';
            }

            parsedRows.push({
              name: rowName,
              price: Number(getCol(cols, ['price', 'variant price', 'regular price', 'السعر'])) || 0,
              sku: getCol(cols, ['sku', 'variant sku']),
              externalProductId: getCol(cols, ['externalproductid', 'variant id', 'id']),
              productUrl: getCol(cols, ['producturl', 'url', 'handle']),
              category: getCol(cols, ['category', 'type', 'product_type', 'الفئة']) || 'عام',
              stockStatus: stock,
            });
          }
        }
      }

      if (parsedRows.length === 0) {
        setIsErrorFeedback(true);
        setFeedback('لم يتم العثور على صفوف منتجات صالحة في الملف.');
        return;
      }

      const { savedCount } = await mergeBatchIntoCatalog(parsedRows);
      setShowBulkModal(false);
      setBulkText('');
      setFeedback(`تم استيراد ومزامنة ${savedCount} منتجاً إلى الكتالوج.`);
    } catch {
      setIsErrorFeedback(true);
      setFeedback('تعذر قراءة تنسيق JSON أو CSV. تأكد من صحة الأعمدة.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (file.size > 2 * 1024 * 1024) {
      setIsErrorFeedback(true);
      setFeedback('حجم الملف يتجاوز 2 ميجابايت.');
      return;
    }
    const text = await file.text();
    await parseAndImportText(text);
  };

  const handleLiveStoreSync = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!syncUrl.trim()) return;
    setIsSyncingUrl(true);
    setFeedback('');
    setIsErrorFeedback(false);
    try {
      const { source, items } = await importCatalogFromUrl(syncUrl.trim());
      const { savedCount } = await mergeBatchIntoCatalog(items);
      const sourceLabel =
        source === 'shopify' ? 'Shopify' : source === 'woocommerce' ? 'WooCommerce' : 'JSON Feed';
      setFeedback(`تم سحب ومزامنة ${savedCount} منتجاً مباشرة من متجر (${sourceLabel}).`);
    } catch (err) {
      setIsErrorFeedback(true);
      setFeedback(err instanceof Error ? err.message : 'تعذر مزامنة المنتجات من الرابط.');
    } finally {
      setIsSyncingUrl(false);
    }
  };

  const handleDelete = async (itemId: string) => {
    await deleteCatalogProduct(storeId, itemId);
    onCatalogChange(catalog.filter((c) => c.id !== itemId));
  };

  const handleCycleStock = async (item: CatalogProduct) => {
    const order: StockStatus[] = ['IN_STOCK', 'LOW_STOCK', 'OUT_OF_STOCK'];
    const nextStatus = order[(order.indexOf(item.stockStatus) + 1) % order.length];
    const saved = await upsertCatalogProduct(storeId, ownerId, {
      ...item,
      stockStatus: nextStatus,
    });
    onCatalogChange(catalog.map((c) => (c.id === saved.id ? saved : c)));
  };

  const filtered = catalog.filter((item) => {
    const q = search.trim().toLowerCase();
    if (!q) return true;
    return (
      item.name.toLowerCase().includes(q) ||
      item.sku.toLowerCase().includes(q) ||
      item.externalProductId.toLowerCase().includes(q) ||
      item.category.toLowerCase().includes(q)
    );
  });

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="font-display text-xl font-bold text-ink">كتالوج المنتجات والـ SKU</h2>
          <p className="text-xs text-ink-muted mt-1 leading-relaxed">
            استورد منتجات متجرك تلقائياً من رابط المتجر أو عبر ملف CSV/JSON، ليتم ربطها ذكياً بنقاط الصور التفاعلية.
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0 flex-wrap">
          <button
            type="button"
            disabled={isSubmitting}
            onClick={() => fileInputRef.current?.click()}
            className="px-4 py-2.5 border border-line-strong hover:border-ink hover:bg-white bg-surface text-ink rounded-xl text-xs font-bold inline-flex items-center gap-2 whitespace-nowrap cursor-pointer transition-colors disabled:opacity-50"
          >
            <FolderUp size={14} />
            <span>رفع ملف CSV / JSON</span>
          </button>
          <input
            ref={fileInputRef}
            type="file"
            accept=".csv,.json,text/csv,application/json"
            onChange={handleFileUpload}
            className="hidden"
          />

          <button
            type="button"
            onClick={() => setShowBulkModal(!showBulkModal)}
            className="px-4 py-2.5 bg-ink hover:bg-ink-soft text-white rounded-xl text-xs font-bold inline-flex items-center gap-2 whitespace-nowrap cursor-pointer transition-colors"
          >
            <Upload size={14} />
            <span>لصق بيانات CSV / JSON</span>
          </button>
        </div>
      </div>

      {/* Live Store URL Sync Bar (Shopify / WooCommerce / Feed) */}
      <form
        onSubmit={handleLiveStoreSync}
        className="bg-white border border-line rounded-2xl p-5 flex flex-col md:flex-row md:items-end gap-3"
      >
        <div className="flex-1 space-y-1.5">
          <label
            htmlFor="live-catalog-url"
            className="text-xs font-bold text-ink flex items-center gap-1.5"
          >
            <Globe size={14} className="text-ink-muted" />
            <span>مزامنة مباشرة من رابط متجرك (Shopify / WooCommerce / JSON Feed)</span>
          </label>
          <input
            id="live-catalog-url"
            type="text"
            dir="ltr"
            value={syncUrl}
            onChange={(e) => setSyncUrl(e.target.value)}
            placeholder="https://yourstore.com"
            className="w-full bg-surface border border-line-strong rounded-xl px-3.5 py-2.5 text-xs font-mono-code text-ink focus:bg-white focus:border-ink outline-none"
          />
        </div>
        <button
          type="submit"
          disabled={isSyncingUrl || !syncUrl.trim()}
          className="px-5 py-2.5 bg-ink hover:bg-ink-soft text-white rounded-xl text-xs font-bold inline-flex items-center justify-center gap-2 whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50 transition-colors"
        >
          {isSyncingUrl && <Loader2 size={14} className="animate-spin" />}
          <span>{isSyncingUrl ? 'جاري السحب...' : 'سحب المنتجات الآن'}</span>
        </button>
      </form>

      {feedback && (
        <div
          className={`p-3.5 rounded-xl text-xs font-semibold border ${
            isErrorFeedback
              ? 'bg-red-50 border-red-200 text-red-900'
              : 'bg-surface border-line-strong text-ink'
          }`}
        >
          {feedback}
        </div>
      )}

      {showBulkModal && (
        <div className="bg-white border border-line rounded-2xl p-5 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <div className="text-sm font-bold text-ink flex items-center gap-2">
              <FileSpreadsheet size={16} />
              <span>لصق بيانات المنتجات (يدعم تصدير Shopify / WooCommerce / CSV / JSON)</span>
            </div>
            <button
              type="button"
              onClick={() => setBulkText(SAMPLE_CSV)}
              className="text-xs font-semibold text-ink hover:underline cursor-pointer"
            >
              تعبئة مثال جاهز
            </button>
          </div>
          <textarea
            rows={5}
            dir="ltr"
            value={bulkText}
            onChange={(e) => setBulkText(e.target.value)}
            placeholder="name,price,sku,externalProductId,productUrl,category,stockStatus"
            className="w-full bg-surface border border-line-strong rounded-xl p-3 text-xs font-mono-code text-ink focus:bg-white focus:border-ink outline-none"
          />
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setShowBulkModal(false)}
              className="px-4 py-2 border border-line rounded-xl text-xs font-semibold text-ink-muted hover:text-ink hover:bg-surface cursor-pointer transition-colors"
            >
              إلغاء
            </button>
            <button
              type="button"
              disabled={isSubmitting || !bulkText.trim()}
              onClick={() => void parseAndImportText(bulkText)}
              className="px-4 py-2 bg-ink hover:bg-ink-soft text-white rounded-xl text-xs font-bold inline-flex items-center gap-2 disabled:opacity-50 cursor-pointer transition-colors"
            >
              {isSubmitting && <Loader2 size={14} className="animate-spin" />}
              <span>استيراد الآن</span>
            </button>
          </div>
        </div>
      )}

      {/* Quick Add Single Product */}
      <form
        onSubmit={handleAddSingle}
        className="bg-white border border-line rounded-2xl p-5 grid grid-cols-1 md:grid-cols-6 gap-3 items-end"
      >
        <div className="md:col-span-2">
          <label className="block text-xs font-semibold text-ink-soft mb-1.5">اسم المنتج</label>
          <input
            type="text"
            required
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="مثال: كنبة بوكلية ثلاثية"
            className="w-full bg-surface border border-line rounded-xl px-3 py-2 text-xs text-ink focus:bg-white focus:border-ink outline-none"
          />
        </div>
        <div>
          <label className="block text-xs font-semibold text-ink-soft mb-1.5">السعر ({currency})</label>
          <input
            type="number"
            min={0}
            value={price}
            onChange={(e) => setPrice(e.target.value)}
            placeholder="0"
            className="w-full bg-surface border border-line rounded-xl px-3 py-2 text-xs text-ink tabular-nums focus:bg-white focus:border-ink outline-none"
          />
        </div>
        <div>
          <label className="block text-xs font-semibold text-ink-soft mb-1.5">SKU</label>
          <input
            type="text"
            dir="ltr"
            value={sku}
            onChange={(e) => setSku(e.target.value)}
            placeholder="SKU-101"
            className="w-full bg-surface border border-line rounded-xl px-3 py-2 text-xs font-mono-code text-ink focus:bg-white focus:border-ink outline-none"
          />
        </div>
        <div>
          <label className="block text-xs font-semibold text-ink-soft mb-1.5">معرّف المنصة (ID)</label>
          <input
            type="text"
            dir="ltr"
            value={externalProductId}
            onChange={(e) => setExternalProductId(e.target.value)}
            placeholder="Variant / Product ID"
            className="w-full bg-surface border border-line rounded-xl px-3 py-2 text-xs font-mono-code text-ink focus:bg-white focus:border-ink outline-none"
          />
        </div>
        <div>
          <button
            type="submit"
            disabled={isSubmitting}
            className="w-full py-2 px-4 bg-ink hover:bg-ink-soft text-white rounded-xl text-xs font-bold inline-flex items-center justify-center gap-1.5 whitespace-nowrap disabled:opacity-50 cursor-pointer transition-colors"
          >
            <Plus size={14} />
            <span>إضافة</span>
          </button>
        </div>
        <div className="md:col-span-3">
          <label className="block text-xs font-semibold text-ink-soft mb-1.5">رابط المنتج في المتجر</label>
          <input
            type="url"
            dir="ltr"
            value={productUrl}
            onChange={(e) => setProductUrl(e.target.value)}
            placeholder="https://mystore.com/products/item"
            className="w-full bg-surface border border-line rounded-xl px-3 py-2 text-xs font-mono-code text-ink focus:bg-white focus:border-ink outline-none"
          />
        </div>
        <div className="md:col-span-2">
          <label className="block text-xs font-semibold text-ink-soft mb-1.5">الفئة</label>
          <input
            type="text"
            value={category}
            onChange={(e) => setCategory(e.target.value)}
            className="w-full bg-surface border border-line rounded-xl px-3 py-2 text-xs text-ink focus:bg-white focus:border-ink outline-none"
          />
        </div>
        <div>
          <label className="block text-xs font-semibold text-ink-soft mb-1.5">التوفر</label>
          <select
            value={stockStatus}
            onChange={(e) => setStockStatus(e.target.value as StockStatus)}
            className="w-full bg-surface border border-line rounded-xl px-3 py-2 text-xs text-ink focus:bg-white focus:border-ink outline-none"
          >
            <option value="IN_STOCK">متوفر</option>
            <option value="LOW_STOCK">كمية محدودة</option>
            <option value="OUT_OF_STOCK">غير متوفر</option>
          </select>
        </div>
      </form>

      {/* Catalog Table */}
      <div className="bg-white border border-line rounded-2xl overflow-hidden">
        <div className="p-4 border-b border-line flex items-center justify-between gap-4">
          <div className="relative flex-1 max-w-sm">
            <Search size={14} className="absolute right-3 top-1/2 -translate-y-1/2 text-ink-subtle" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="بحث بالاسم أو الفئة أو SKU أو المعرّف..."
              className="w-full pr-9 pl-3 py-2 bg-surface border border-line rounded-xl text-xs text-ink focus:bg-white focus:border-ink outline-none"
            />
          </div>
          <span className="text-xs text-ink-muted tabular-nums whitespace-nowrap font-medium">
            {filtered.length} منتج
          </span>
        </div>

        {filtered.length === 0 ? (
          <div className="p-10 text-center text-xs text-ink-muted">
            لا توجد منتجات في الكتالوج حتى الآن. اسحب منتجاتك من رابط المتجر أو ارفع ملف CSV/JSON لتظهر كخيارات جاهزة للمطابقة الذكية.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-right text-xs">
              <thead className="bg-surface text-ink-muted border-b border-line">
                <tr>
                  <th className="py-3 px-4 font-bold">المنتج</th>
                  <th className="py-3 px-4 font-bold">SKU</th>
                  <th className="py-3 px-4 font-bold">معرّف المنصة</th>
                  <th className="py-3 px-4 font-bold">التوفر</th>
                  <th className="py-3 px-4 font-bold">السعر</th>
                  <th className="py-3 px-4 font-bold w-16">إجراء</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {filtered.map((item) => (
                  <tr key={item.id} className="hover:bg-surface transition-colors">
                    <td className="py-3 px-4 font-semibold text-ink">
                      <div>{item.name}</div>
                      {item.category && (
                        <div className="text-[11px] font-normal text-ink-subtle">{item.category}</div>
                      )}
                    </td>
                    <td className="py-3 px-4 font-mono-code text-ink-muted">{item.sku || '—'}</td>
                    <td className="py-3 px-4 font-mono-code text-ink-muted">
                      {item.externalProductId || '—'}
                    </td>
                    <td className="py-3 px-4">
                      <button
                        type="button"
                        onClick={() => void handleCycleStock(item)}
                        title="انقر لتغيير حالة التوفر"
                        className={`text-xs font-semibold hover:underline cursor-pointer ${
                          item.stockStatus === 'OUT_OF_STOCK'
                            ? 'text-red-700'
                            : item.stockStatus === 'LOW_STOCK'
                              ? 'text-amber-700'
                              : 'text-ink-soft'
                        }`}
                      >
                        {item.stockStatus === 'IN_STOCK'
                          ? 'متوفر'
                          : item.stockStatus === 'LOW_STOCK'
                            ? 'محدود'
                            : 'نافذ'}
                      </button>
                    </td>
                    <td className="py-3 px-4 font-bold tabular-nums text-ink">
                      {item.price} {currency}
                    </td>
                    <td className="py-3 px-4">
                      <button
                        type="button"
                        onClick={() => void handleDelete(item.id)}
                        aria-label="حذف المنتج"
                        className="p-1.5 text-ink-subtle hover:text-red-600 hover:bg-red-50 rounded-lg transition-colors cursor-pointer"
                      >
                        <Trash2 size={14} />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
};

