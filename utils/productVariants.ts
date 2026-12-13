import type { CurrencyCode, Product } from '../types';

export interface ResolvedProductVariant {
  sizes: NonNullable<Product['sizes']>;
  colors: NonNullable<Product['colors']>;
  sizeObj: NonNullable<Product['sizes']>[number] | undefined;
  colorObj: NonNullable<Product['colors']>[number] | undefined;
  price: number;
  sku: string;
  compareAt: number | undefined;
  discountPct: number;
  unitLabel: string;
  metaParts: Array<{ label: string; value: string }>;
}

const CURRENCY_LABELS: Record<CurrencyCode, string> = {
  EGP: 'ج.م',
  SAR: 'ر.س',
  AED: 'د.إ',
  KWD: 'د.ك',
  USD: '$',
};

export const formatCurrencyLabel = (currency: CurrencyCode = 'EGP'): string =>
  CURRENCY_LABELS[currency] || currency;

export const formatUnitLabel = (unit?: string, unitValue?: number): string => {
  const clean = (unit || '').trim();
  if (!clean) return '';
  return typeof unitValue === 'number' && unitValue > 0 ? `${unitValue} ${clean}` : clean;
};

export const getProductCartKey = (product: {
  id: string;
  selectedSize?: string;
  selectedColor?: { name: string; hex: string };
}): string => `${product.id}__${product.selectedSize || ''}__${product.selectedColor?.name || ''}`;

export const sanitizeProductUrl = (raw?: string): string => {
  if (!raw) return '';
  try {
    const parsed = new URL(raw.trim());
    return parsed.protocol === 'https:' || parsed.protocol === 'http:' ? parsed.toString() : '';
  } catch {
    return '';
  }
};

export const resolveProductVariant = (
  product: Product,
  selectedSize: string,
  selectedColorName: string
): ResolvedProductVariant => {
  const sizes = Array.isArray(product.sizes) ? product.sizes : [];
  const colors = Array.isArray(product.colors) ? product.colors : [];
  const sizeObj = sizes.find((s) => s.label === selectedSize) || sizes[0];
  const colorObj = colors.find((c) => c.name === selectedColorName) || colors[0];

  const basePrice = Number(product.price) || 0;
  const price =
    typeof sizeObj?.price === 'number' && sizeObj.price >= 0
      ? sizeObj.price
      : typeof colorObj?.price === 'number' && colorObj.price >= 0
        ? colorObj.price
        : basePrice;

  const sku = sizeObj?.sku?.trim() || colorObj?.sku?.trim() || product.sku || '';
  const compareAt =
    typeof product.compareAtPrice === 'number' && product.compareAtPrice > price
      ? product.compareAtPrice
      : undefined;
  const discountPct = compareAt ? Math.round(((compareAt - price) / compareAt) * 100) : 0;
  const unitLabel = formatUnitLabel(product.unit, product.unitValue);

  const metaParts: Array<{ label: string; value: string }> = [];
  if (product.brand?.trim()) metaParts.push({ label: 'الماركة', value: product.brand.trim() });
  if (product.material?.trim()) metaParts.push({ label: 'الخامة', value: product.material.trim() });
  if (product.dimensions?.trim())
    metaParts.push({ label: 'الأبعاد', value: product.dimensions.trim() });
  if (product.weight?.trim()) metaParts.push({ label: 'الوزن', value: product.weight.trim() });
  if (Array.isArray(product.specs)) {
    for (const s of product.specs) {
      if (s.label?.trim() && s.value?.trim()) {
        metaParts.push({ label: s.label.trim(), value: s.value.trim() });
      }
    }
  }

  return {
    sizes,
    colors,
    sizeObj,
    colorObj,
    price,
    sku,
    compareAt,
    discountPct,
    unitLabel,
    metaParts,
  };
};
