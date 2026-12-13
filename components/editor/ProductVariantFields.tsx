import React, { useEffect, useState } from 'react';
import { ChevronDown, Palette, Plus, Ruler, SlidersHorizontal, X } from 'lucide-react';
import type {
  CurrencyCode,
  Product,
  ProductColorOption,
  ProductSizeOption,
  ProductSpecItem,
} from '../../types';
import { COLOR_PRESETS, PRODUCT_UNITS, SIZE_PRESET_GROUPS } from './variantPresets';

export { PRODUCT_UNITS };

interface ProductVariantFieldsProps {
  product: Product;
  currency: CurrencyCode;
  onChange: (updates: Partial<Product>) => void;
}

export const ProductVariantFields: React.FC<ProductVariantFieldsProps> = ({
  product,
  currency,
  onChange,
}) => {
  const sizes = product.sizes || [];
  const colors = product.colors || [];
  const specs = product.specs || [];
  const hasSpecs = Boolean(
    product.brand || product.material || product.dimensions || product.weight || specs.length > 0
  );

  const [sizesOpen, setSizesOpen] = useState(sizes.length > 0);
  const [colorsOpen, setColorsOpen] = useState(colors.length > 0);
  const [specsOpen, setSpecsOpen] = useState(hasSpecs);
  const [activePresetGroup, setActivePresetGroup] = useState(SIZE_PRESET_GROUPS[0].id);

  // Sync open panels smoothly when merchant switches to another pinned product
  useEffect(() => {
    setSizesOpen((product.sizes?.length || 0) > 0);
    setColorsOpen((product.colors?.length || 0) > 0);
    setSpecsOpen(
      Boolean(
        product.brand ||
          product.material ||
          product.dimensions ||
          product.weight ||
          (product.specs?.length || 0) > 0
      )
    );
  }, [product.id]);

  const compareAt = Number(product.compareAtPrice || 0);
  const hasDiscount = compareAt > product.price && product.price >= 0;
  const discountPct = hasDiscount ? Math.round(((compareAt - product.price) / compareAt) * 100) : 0;

  // Sizes helpers
  const addSizeRow = (label = '') => {
    if (sizes.length >= 20) return;
    const next: ProductSizeOption = {
      id: `sz_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`,
      label,
    };
    onChange({ sizes: [...sizes, next] });
    setSizesOpen(true);
  };

  const togglePresetSize = (label: string) => {
    const exists = sizes.some((s) => s.label.trim() === label);
    if (exists) {
      onChange({ sizes: sizes.filter((s) => s.label.trim() !== label) });
    } else if (sizes.length < 20) {
      addSizeRow(label);
    }
  };

  const addAllPresetSizes = (values: string[]) => {
    const existingLabels = new Set(sizes.map((s) => s.label.trim()));
    const additions: ProductSizeOption[] = values
      .filter((v) => !existingLabels.has(v))
      .slice(0, Math.max(0, 20 - sizes.length))
      .map((label, i) => ({
        id: `sz_${Date.now()}_${i}`,
        label,
      }));
    if (additions.length > 0) {
      onChange({ sizes: [...sizes, ...additions] });
    }
    setSizesOpen(true);
  };

  const updateSizeRow = (id: string, patch: Partial<ProductSizeOption>) => {
    onChange({
      sizes: sizes.map((s) => (s.id === id ? { ...s, ...patch } : s)),
    });
  };

  const removeSizeRow = (id: string) => {
    onChange({ sizes: sizes.filter((s) => s.id !== id) });
  };

  // Colors helpers
  const addColorRow = (name = '', hex = '#0F172A') => {
    if (colors.length >= 20) return;
    const next: ProductColorOption = {
      id: `clr_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`,
      name,
      hex,
    };
    onChange({ colors: [...colors, next] });
    setColorsOpen(true);
  };

  const togglePresetColor = (preset: { name: string; hex: string }) => {
    const exists = colors.some((c) => c.name.trim() === preset.name);
    if (exists) {
      onChange({ colors: colors.filter((c) => c.name.trim() !== preset.name) });
    } else if (colors.length < 20) {
      addColorRow(preset.name, preset.hex);
    }
  };

  const updateColorRow = (id: string, patch: Partial<ProductColorOption>) => {
    onChange({
      colors: colors.map((c) => (c.id === id ? { ...c, ...patch } : c)),
    });
  };

  const removeColorRow = (id: string) => {
    onChange({ colors: colors.filter((c) => c.id !== id) });
  };

  // Custom specs helpers
  const addSpecRow = () => {
    if (specs.length >= 15) return;
    onChange({ specs: [...specs, { label: '', value: '' }] });
    setSpecsOpen(true);
  };

  const updateSpecRow = (index: number, patch: Partial<ProductSpecItem>) => {
    onChange({
      specs: specs.map((sp, i) => (i === index ? { ...sp, ...patch } : sp)),
    });
  };

  const removeSpecRow = (index: number) => {
    onChange({ specs: specs.filter((_, i) => i !== index) });
  };

  const currentPreset =
    SIZE_PRESET_GROUPS.find((g) => g.id === activePresetGroup) || SIZE_PRESET_GROUPS[0];

  return (
    <div className="space-y-3">
      {/* Description */}
      <textarea
        rows={2}
        value={product.description}
        onChange={(e) => onChange({ description: e.target.value })}
        placeholder="وصف مختصر للمنتج يظهر للعميل..."
        maxLength={500}
        className="w-full border border-slate-300 rounded-lg px-3 py-2 text-xs text-slate-900 resize-none focus:border-blue-600 outline-none"
      />

      {/* Price & Compare-At Price (Before Discount) */}
      <div className="space-y-1.5">
        <div className="grid grid-cols-2 gap-2">
          <div className="space-y-1">
            <label className="text-[11px] font-semibold text-slate-600">
              السعر الحالي ({currency})
            </label>
            <input
              type="number"
              min={0}
              step="any"
              value={product.price}
              onChange={(e) => onChange({ price: Math.max(0, Number(e.target.value) || 0) })}
              placeholder="0"
              className="w-full border border-slate-300 rounded-lg px-2.5 py-2 text-xs font-bold tabular-nums text-slate-900 focus:border-blue-600 outline-none"
            />
          </div>
          <div className="space-y-1">
            <label className="text-[11px] font-semibold text-slate-600">
              السعر قبل الخصم
            </label>
            <input
              type="number"
              min={0}
              step="any"
              value={product.compareAtPrice ?? ''}
              onChange={(e) => {
                const raw = e.target.value.trim();
                onChange({
                  compareAtPrice: raw === '' ? undefined : Math.max(0, Number(raw) || 0),
                });
              }}
              placeholder="اختياري"
              className="w-full border border-slate-300 rounded-lg px-2.5 py-2 text-xs tabular-nums text-slate-700 focus:border-blue-600 outline-none"
            />
          </div>
        </div>
        {hasDiscount && (
          <div className="px-2.5 py-1 bg-emerald-50 border border-emerald-200 rounded-md text-[11px] font-bold text-emerald-700 tabular-nums flex items-center justify-between">
            <span>خصم تلقائي: {discountPct}%-</span>
            <span>
              توفير {(compareAt - product.price).toLocaleString('en-US')} {currency}
            </span>
          </div>
        )}
      </div>

      {/* Category + Unit & Value (قطعة / لتر / كجم ...) */}
      <div className="grid grid-cols-12 gap-2">
        <div className="col-span-5 space-y-1">
          <label className="text-[11px] font-semibold text-slate-600">الفئة</label>
          <input
            type="text"
            value={product.category}
            onChange={(e) => onChange({ category: e.target.value })}
            placeholder="عام"
            className="w-full border border-slate-300 rounded-lg px-2.5 py-2 text-xs text-slate-900 focus:border-blue-600 outline-none"
          />
        </div>
        <div className="col-span-3 space-y-1">
          <label className="text-[11px] font-semibold text-slate-600">القدر</label>
          <input
            type="number"
            min={0}
            step="any"
            value={product.unitValue ?? ''}
            onChange={(e) => {
              const raw = e.target.value.trim();
              onChange({ unitValue: raw === '' ? undefined : Math.max(0, Number(raw) || 0) });
            }}
            placeholder="1"
            className="w-full border border-slate-300 rounded-lg px-2 py-2 text-xs tabular-nums text-slate-900 text-center focus:border-blue-600 outline-none"
          />
        </div>
        <div className="col-span-4 space-y-1">
          <label className="text-[11px] font-semibold text-slate-600">الوحدة</label>
          <select
            value={product.unit || 'قطعة'}
            onChange={(e) => onChange({ unit: e.target.value })}
            className="w-full border border-slate-300 rounded-lg px-2 py-2 text-xs bg-white text-slate-900 focus:border-blue-600 outline-none"
          >
            {PRODUCT_UNITS.map((u) => (
              <option key={u} value={u}>
                {u}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* + Add Sizes / Dimensions Section */}
      <div className="border border-slate-200 rounded-xl overflow-hidden bg-slate-50/70">
        <button
          type="button"
          onClick={() => {
            if (!sizesOpen && sizes.length === 0) {
              setSizesOpen(true);
            } else {
              setSizesOpen((prev) => !prev);
            }
          }}
          className="w-full px-3 py-2.5 flex items-center justify-between gap-2 text-xs font-bold text-slate-800 hover:bg-slate-100/80 transition-colors cursor-pointer"
        >
          <span className="inline-flex items-center gap-2">
            <span className="w-5 h-5 rounded-md bg-slate-900 text-white flex items-center justify-center">
              <Plus size={12} />
            </span>
            <Ruler size={13} className="text-slate-500" />
            <span>إضافة أحجام ومقاسات</span>
            {sizes.length > 0 && (
              <span className="px-1.5 py-0.5 rounded bg-blue-100 text-blue-800 text-[10px] tabular-nums">
                {sizes.length}
              </span>
            )}
          </span>
          <ChevronDown
            size={14}
            className={`text-slate-500 transition-transform ${sizesOpen ? 'rotate-180' : ''}`}
          />
        </button>

        {sizesOpen && (
          <div className="p-3 pt-2 border-t border-slate-200 bg-white space-y-2.5">
            {/* Quick Preset Group Tabs */}
            <div className="flex items-center gap-1 overflow-x-auto pb-1">
              {SIZE_PRESET_GROUPS.map((grp) => (
                <button
                  key={grp.id}
                  type="button"
                  onClick={() => setActivePresetGroup(grp.id)}
                  className={`px-2 py-1 rounded-md text-[10px] font-bold whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                    activePresetGroup === grp.id
                      ? 'bg-slate-900 text-white'
                      : 'bg-slate-100 text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {grp.label}
                </button>
              ))}
            </div>

            {/* Preset Chips */}
            <div className="flex flex-wrap gap-1.5">
              {currentPreset.values.map((val) => {
                const selected = sizes.some((s) => s.label.trim() === val);
                return (
                  <button
                    key={val}
                    type="button"
                    onClick={() => togglePresetSize(val)}
                    className={`px-2 py-1 rounded-md border text-[11px] font-semibold transition-colors cursor-pointer ${
                      selected
                        ? 'bg-blue-700 border-blue-700 text-white'
                        : 'bg-slate-50 border-slate-200 text-slate-700 hover:border-slate-400'
                    }`}
                  >
                    {selected ? `✓ ${val}` : `+ ${val}`}
                  </button>
                );
              })}
              <button
                type="button"
                onClick={() => addAllPresetSizes(currentPreset.values)}
                className="px-2 py-1 rounded-md text-[10px] font-bold text-blue-700 hover:bg-blue-50 cursor-pointer"
              >
                إضافة الكل
              </button>
            </div>

            {/* Added Size Rows */}
            {sizes.length > 0 && (
              <div className="space-y-1.5 pt-1 border-t border-slate-100">
                {sizes.map((sz) => (
                  <div key={sz.id} className="grid grid-cols-12 gap-1.5 items-center">
                    <input
                      type="text"
                      value={sz.label}
                      onChange={(e) => updateSizeRow(sz.id, { label: e.target.value })}
                      placeholder="المقاس (مثال: XL أو 1 لتر)"
                      maxLength={48}
                      className="col-span-5 border border-slate-200 rounded-md px-2 py-1.5 text-[11px] text-slate-900"
                    />
                    <input
                      type="number"
                      min={0}
                      step="any"
                      value={sz.price ?? ''}
                      onChange={(e) => {
                        const raw = e.target.value.trim();
                        updateSizeRow(sz.id, {
                          price: raw === '' ? undefined : Math.max(0, Number(raw) || 0),
                        });
                      }}
                      placeholder="سعر خاص"
                      className="col-span-3 border border-slate-200 rounded-md px-1.5 py-1.5 text-[11px] tabular-nums text-slate-700"
                    />
                    <input
                      type="text"
                      dir="ltr"
                      value={sz.sku ?? ''}
                      onChange={(e) => updateSizeRow(sz.id, { sku: e.target.value || undefined })}
                      placeholder="SKU"
                      maxLength={64}
                      className="col-span-3 border border-slate-200 rounded-md px-1.5 py-1.5 text-[10px] font-mono-code text-slate-700"
                    />
                    <button
                      type="button"
                      onClick={() => removeSizeRow(sz.id)}
                      aria-label="حذف المقاس"
                      className="col-span-1 flex items-center justify-center text-slate-400 hover:text-red-600 cursor-pointer"
                    >
                      <X size={13} />
                    </button>
                  </div>
                ))}
              </div>
            )}

            <button
              type="button"
              onClick={() => addSizeRow('')}
              disabled={sizes.length >= 20}
              className="w-full py-1.5 border border-dashed border-slate-300 hover:border-slate-500 rounded-lg text-[11px] font-bold text-slate-700 inline-flex items-center justify-center gap-1 disabled:opacity-40 cursor-pointer"
            >
              <Plus size={12} />
              <span>إضافة مقاس أو حجم مخصص</span>
            </button>
          </div>
        )}
      </div>

      {/* + Add Colors Section */}
      <div className="border border-slate-200 rounded-xl overflow-hidden bg-slate-50/70">
        <button
          type="button"
          onClick={() => setColorsOpen((prev) => !prev)}
          className="w-full px-3 py-2.5 flex items-center justify-between gap-2 text-xs font-bold text-slate-800 hover:bg-slate-100/80 transition-colors cursor-pointer"
        >
          <span className="inline-flex items-center gap-2">
            <span className="w-5 h-5 rounded-md bg-slate-900 text-white flex items-center justify-center">
              <Plus size={12} />
            </span>
            <Palette size={13} className="text-slate-500" />
            <span>إضافة ألوان</span>
            {colors.length > 0 && (
              <span className="inline-flex items-center gap-1 mr-1">
                {colors.slice(0, 4).map((c) => (
                  <span
                    key={c.id}
                    className="w-3.5 h-3.5 rounded-full border border-slate-300"
                    style={{ backgroundColor: c.hex }}
                  />
                ))}
                {colors.length > 4 && (
                  <span className="text-[10px] text-slate-500 tabular-nums">+{colors.length - 4}</span>
                )}
              </span>
            )}
          </span>
          <ChevronDown
            size={14}
            className={`text-slate-500 transition-transform ${colorsOpen ? 'rotate-180' : ''}`}
          />
        </button>

        {colorsOpen && (
          <div className="p-3 pt-2 border-t border-slate-200 bg-white space-y-2.5">
            {/* Common Color Swatches */}
            <div className="flex flex-wrap gap-1.5">
              {COLOR_PRESETS.map((preset) => {
                const selected = colors.some((c) => c.name.trim() === preset.name);
                return (
                  <button
                    key={preset.name}
                    type="button"
                    onClick={() => togglePresetColor(preset)}
                    className={`inline-flex items-center gap-1.5 px-2 py-1 rounded-md border text-[11px] font-semibold transition-colors cursor-pointer ${
                      selected
                        ? 'bg-slate-900 border-slate-900 text-white'
                        : 'bg-slate-50 border-slate-200 text-slate-700 hover:border-slate-400'
                    }`}
                  >
                    <span
                      className="w-3 h-3 rounded-full border border-black/20 shrink-0"
                      style={{ backgroundColor: preset.hex }}
                    />
                    <span>{preset.name}</span>
                  </button>
                );
              })}
            </div>

            {/* Added Color Rows */}
            {colors.length > 0 && (
              <div className="space-y-1.5 pt-1 border-t border-slate-100">
                {colors.map((clr) => (
                  <div key={clr.id} className="flex items-center gap-1.5">
                    <input
                      type="color"
                      value={clr.hex}
                      onChange={(e) => updateColorRow(clr.id, { hex: e.target.value })}
                      aria-label="اختر درجة اللون"
                      className="w-7 h-7 p-0.5 rounded-md border border-slate-200 bg-white cursor-pointer shrink-0"
                    />
                    <input
                      type="text"
                      value={clr.name}
                      onChange={(e) => updateColorRow(clr.id, { name: e.target.value })}
                      placeholder="اسم اللون"
                      maxLength={40}
                      className="flex-1 min-w-0 border border-slate-200 rounded-md px-2 py-1.5 text-[11px] text-slate-900"
                    />
                    <input
                      type="number"
                      min={0}
                      step="any"
                      value={clr.price ?? ''}
                      onChange={(e) => {
                        const raw = e.target.value.trim();
                        updateColorRow(clr.id, {
                          price: raw === '' ? undefined : Math.max(0, Number(raw) || 0),
                        });
                      }}
                      placeholder="سعر خاص"
                      className="w-20 border border-slate-200 rounded-md px-1.5 py-1.5 text-[11px] tabular-nums text-slate-700"
                    />
                    <button
                      type="button"
                      onClick={() => removeColorRow(clr.id)}
                      aria-label="حذف اللون"
                      className="p-1 text-slate-400 hover:text-red-600 shrink-0 cursor-pointer"
                    >
                      <X size={13} />
                    </button>
                  </div>
                ))}
              </div>
            )}

            <button
              type="button"
              onClick={() => addColorRow('', '#1E293B')}
              disabled={colors.length >= 20}
              className="w-full py-1.5 border border-dashed border-slate-300 hover:border-slate-500 rounded-lg text-[11px] font-bold text-slate-700 inline-flex items-center justify-center gap-1 disabled:opacity-40 cursor-pointer"
            >
              <Plus size={12} />
              <span>إضافة لون مخصص</span>
            </button>
          </div>
        )}
      </div>

      {/* + Add Extra Details & Custom Specs Section */}
      <div className="border border-slate-200 rounded-xl overflow-hidden bg-slate-50/70">
        <button
          type="button"
          onClick={() => setSpecsOpen((prev) => !prev)}
          className="w-full px-3 py-2.5 flex items-center justify-between gap-2 text-xs font-bold text-slate-800 hover:bg-slate-100/80 transition-colors cursor-pointer"
        >
          <span className="inline-flex items-center gap-2">
            <span className="w-5 h-5 rounded-md bg-slate-900 text-white flex items-center justify-center">
              <Plus size={12} />
            </span>
            <SlidersHorizontal size={13} className="text-slate-500" />
            <span>إضافة مواصفات وأبعاد</span>
            {hasSpecs && (
              <span className="w-2 h-2 rounded-full bg-blue-600" />
            )}
          </span>
          <ChevronDown
            size={14}
            className={`text-slate-500 transition-transform ${specsOpen ? 'rotate-180' : ''}`}
          />
        </button>

        {specsOpen && (
          <div className="p-3 pt-2 border-t border-slate-200 bg-white space-y-2">
            <div className="grid grid-cols-2 gap-2">
              <input
                type="text"
                value={product.brand || ''}
                onChange={(e) => onChange({ brand: e.target.value })}
                placeholder="الماركة / البراند"
                maxLength={80}
                className="w-full border border-slate-200 rounded-md px-2.5 py-1.5 text-[11px] text-slate-900"
              />
              <input
                type="text"
                value={product.material || ''}
                onChange={(e) => onChange({ material: e.target.value })}
                placeholder="الخامة (خشب، قطن...)"
                maxLength={120}
                className="w-full border border-slate-200 rounded-md px-2.5 py-1.5 text-[11px] text-slate-900"
              />
              <input
                type="text"
                value={product.dimensions || ''}
                onChange={(e) => onChange({ dimensions: e.target.value })}
                placeholder="الأبعاد (120×60×75 سم)"
                maxLength={80}
                className="w-full border border-slate-200 rounded-md px-2.5 py-1.5 text-[11px] text-slate-900"
              />
              <input
                type="text"
                value={product.weight || ''}
                onChange={(e) => onChange({ weight: e.target.value })}
                placeholder="الوزن (مثال: 12 كجم)"
                maxLength={40}
                className="w-full border border-slate-200 rounded-md px-2.5 py-1.5 text-[11px] text-slate-900"
              />
            </div>

            {specs.length > 0 && (
              <div className="space-y-1.5 pt-1 border-t border-slate-100">
                {specs.map((sp, i) => (
                  <div key={i} className="flex items-center gap-1.5">
                    <input
                      type="text"
                      value={sp.label}
                      onChange={(e) => updateSpecRow(i, { label: e.target.value })}
                      placeholder="الميزة (الضمان)"
                      maxLength={60}
                      className="w-2/5 border border-slate-200 rounded-md px-2 py-1.5 text-[11px] text-slate-900"
                    />
                    <input
                      type="text"
                      value={sp.value}
                      onChange={(e) => updateSpecRow(i, { value: e.target.value })}
                      placeholder="القيمة (سنتان)"
                      maxLength={120}
                      className="flex-1 min-w-0 border border-slate-200 rounded-md px-2 py-1.5 text-[11px] text-slate-900"
                    />
                    <button
                      type="button"
                      onClick={() => removeSpecRow(i)}
                      aria-label="حذف المواصفة"
                      className="p-1 text-slate-400 hover:text-red-600 cursor-pointer"
                    >
                      <X size={13} />
                    </button>
                  </div>
                ))}
              </div>
            )}

            <button
              type="button"
              onClick={addSpecRow}
              disabled={specs.length >= 15}
              className="w-full py-1.5 border border-dashed border-slate-300 hover:border-slate-500 rounded-lg text-[11px] font-bold text-slate-700 inline-flex items-center justify-center gap-1 disabled:opacity-40 cursor-pointer"
            >
              <Plus size={12} />
              <span>إضافة مواصفة مخصصة (ضمان، بلد الصنع...)</span>
            </button>
          </div>
        )}
      </div>
    </div>
  );
};
