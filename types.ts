export type StockStatus = 'IN_STOCK' | 'LOW_STOCK' | 'OUT_OF_STOCK';

export type PlatformType = 'custom' | 'shopify' | 'salla' | 'zid' | 'woocommerce';

export type CurrencyCode = 'SAR' | 'EGP' | 'AED' | 'KWD' | 'USD';

export type UserPlan = 'starter' | 'growth' | 'enterprise';

export type UserRole = 'merchant' | 'admin';

export type DisplayMode = 'masonry' | 'grid' | 'slider' | 'spotlight';

export interface ProductSizeOption {
  id: string;
  label: string;
  price?: number;
  sku?: string;
}

export interface ProductColorOption {
  id: string;
  name: string;
  hex: string;
  price?: number;
  sku?: string;
}

export interface ProductSpecItem {
  label: string;
  value: string;
}

export interface Product {
  id: string;
  name: string;
  description: string;
  price: number;
  compareAtPrice?: number;
  unit?: string;
  unitValue?: number;
  category: string;
  brand?: string;
  material?: string;
  dimensions?: string;
  weight?: string;
  sizes?: ProductSizeOption[];
  colors?: ProductColorOption[];
  specs?: ProductSpecItem[];
  confidence: number;
  stockStatus: StockStatus;
  x: number; // Percentage 0-100
  y: number; // Percentage 0-100
  sku: string;
  externalProductId: string;
  productUrl: string;
  // Transient customer selection emitted on add-to-cart
  selectedSize?: string;
  selectedColor?: { name: string; hex: string };
  selectedQuantity?: number;
}

export interface CartItem extends Product {
  quantity: number;
  cartKey?: string;
}

export interface StoreSection {
  id: string;
  name: string;
  summary: string;
  image: string; // Hosted URL or asset URL
  orderIndex: number;
  products: Product[];
}

export interface Shop {
  id: string;
  ownerId: string;
  name: string;
  type: string;
  platform: PlatformType;
  storeDomain: string;
  currency: CurrencyCode;
  accentColor: string;
  displayMode: DisplayMode;
  bundleDiscountPct?: number;
  coverImage: string;
  isPublished: boolean;
  sceneCount: number;
  productCount: number;
  sections: StoreSection[];
}

export interface UserProfile {
  uid: string;
  email: string;
  displayName: string;
  photoURL: string;
  plan: UserPlan;
  role: UserRole;
  provider?: string;
}

export interface AdminUserRecord extends UserProfile {
  createdAt?: Date | null;
  updatedAt?: Date | null;
}

export interface PlatformConfig {
  platformName: string;
  supportEmail: string;
  supportWhatsapp: string;
  allowRegistrations: boolean;
  announcementEnabled: boolean;
  announcementText: string;
  defaultPlan: UserPlan;
}

export interface StoreIntegrationConfig {
  storeId: string;
  ownerId: string;
  webhookUrl: string;
  webhookSecret: string;
  autoSyncOnSave: boolean;
  platformStoreId: string;
  lastSyncAt: string;
  lastSyncStatus: string;
}

export interface CatalogProduct {
  id: string;
  storeId: string;
  ownerId: string;
  name: string;
  price: number;
  sku: string;
  externalProductId: string;
  productUrl: string;
  category: string;
  stockStatus: StockStatus;
}

export type WorkspaceTab = 'overview' | 'scenes' | 'catalog' | 'integrations' | 'settings' | 'preview';
export type AdminTab = 'overview' | 'stores' | 'users' | 'platform';
