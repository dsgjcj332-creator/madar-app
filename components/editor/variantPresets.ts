export const PRODUCT_UNITS = [
  'قطعة',
  'لتر',
  'مل',
  'كجم',
  'جم',
  'متر',
  'سم',
  'علبة',
  'عبوة',
  'كرتونة',
  'طاقم',
  'زوج',
  'باقة',
];

export const SIZE_PRESET_GROUPS: Array<{ id: string; label: string; values: string[] }> = [
  { id: 'clothes', label: 'ملابس', values: ['XS', 'S', 'M', 'L', 'XL', 'XXL'] },
  { id: 'shoes', label: 'أحذية', values: ['38', '39', '40', '41', '42', '43', '44'] },
  { id: 'general', label: 'أحجام', values: ['صغير', 'وسط', 'كبير', 'عائلي'] },
  { id: 'furniture', label: 'أبعاد', values: ['100×60 سم', '120×60 سم', '140×70 سم', '160×80 سم'] },
  { id: 'liquid', label: 'سعات', values: ['250 مل', '500 مل', '1 لتر', '1.5 لتر', '2 لتر'] },
  { id: 'weight', label: 'أوزان', values: ['250 جم', '500 جم', '1 كجم', '2 كجم'] },
];

export const COLOR_PRESETS: Array<{ name: string; hex: string }> = [
  { name: 'أسود', hex: '#0F172A' },
  { name: 'أبيض', hex: '#FFFFFF' },
  { name: 'رمادي', hex: '#64748B' },
  { name: 'بيج', hex: '#D6C7B2' },
  { name: 'بني', hex: '#6B4423' },
  { name: 'خشبي فاتح', hex: '#C69C6D' },
  { name: 'جوزي', hex: '#4A2E1B' },
  { name: 'كحلي', hex: '#1E3A8A' },
  { name: 'أزرق', hex: '#2563EB' },
  { name: 'زيتوني', hex: '#4D7C0F' },
  { name: 'أحمر', hex: '#DC2626' },
  { name: 'ذهبي', hex: '#CA8A04' },
];
