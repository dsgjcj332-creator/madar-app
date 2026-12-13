import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from './firebase';
import type {
  CatalogProduct,
  CurrencyCode,
  DisplayMode,
  PlatformType,
  Product,
  Shop,
  StockStatus,
  StoreIntegrationConfig,
  StoreSection,
} from '../types';

const normalizeStock = (val: unknown): StockStatus => {
  if (val === 'LOW_STOCK' || val === 'OUT_OF_STOCK' || val === 'IN_STOCK') return val;
  return 'IN_STOCK';
};

const normalizeDisplayMode = (val: unknown): DisplayMode => {
  if (val === 'grid' || val === 'slider' || val === 'spotlight' || val === 'masonry') return val;
  return 'masonry';
};

const normalizeBundleDiscountPct = (val: unknown): number => {
  const n = Math.round(Number(val ?? 0));
  if (!Number.isFinite(n) || n <= 0) return 0;
  return Math.min(80, n);
};

export const sanitizeSceneProduct = (p: Partial<Product>, idx = 0): Product => {
  const base: Product = {
    id: String(p.id || `prod_${Date.now()}_${idx}`).replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 128),
    name: String(p.name || 'منتج').trim().slice(0, 160) || 'منتج',
    description: String(p.description || '').trim().slice(0, 500),
    price: Number.isFinite(Number(p.price)) && Number(p.price) >= 0 ? Number(p.price) : 0,
    category: String(p.category || 'عام').trim().slice(0, 80) || 'عام',
    confidence:
      Number.isFinite(Number(p.confidence)) && Number(p.confidence) >= 0 && Number(p.confidence) <= 1
        ? Number(p.confidence)
        : 0.9,
    stockStatus: normalizeStock(p.stockStatus),
    x: Math.min(100, Math.max(0, Number.isFinite(Number(p.x)) ? Number(p.x) : 50)),
    y: Math.min(100, Math.max(0, Number.isFinite(Number(p.y)) ? Number(p.y) : 50)),
    sku: String(p.sku || '').trim().slice(0, 100),
    externalProductId: String(p.externalProductId || '').trim().slice(0, 128),
    productUrl: String(p.productUrl || '').trim().slice(0, 512),
  };

  if (p.compareAtPrice !== undefined && p.compareAtPrice !== null) {
    const cap = Number(p.compareAtPrice);
    if (Number.isFinite(cap) && cap > 0) base.compareAtPrice = cap;
  }

  const unit = typeof p.unit === 'string' ? p.unit.trim().slice(0, 32) : '';
  if (unit) base.unit = unit;

  if (p.unitValue !== undefined && p.unitValue !== null) {
    const uv = Number(p.unitValue);
    if (Number.isFinite(uv) && uv > 0) base.unitValue = uv;
  }

  const brand = typeof p.brand === 'string' ? p.brand.trim().slice(0, 80) : '';
  if (brand) base.brand = brand;

  const material = typeof p.material === 'string' ? p.material.trim().slice(0, 120) : '';
  if (material) base.material = material;

  const dimensions = typeof p.dimensions === 'string' ? p.dimensions.trim().slice(0, 80) : '';
  if (dimensions) base.dimensions = dimensions;

  const weight = typeof p.weight === 'string' ? p.weight.trim().slice(0, 40) : '';
  if (weight) base.weight = weight;

  if (Array.isArray(p.sizes)) {
    const cleanSizes = p.sizes
      .slice(0, 20)
      .map((s, sIdx) => {
        const label = String(s?.label || '').trim().slice(0, 48);
        if (!label) return null;
        const entry: { id: string; label: string; price?: number; sku?: string } = {
          id: String(s?.id || `sz_${sIdx}_${Date.now()}`).replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 64),
          label,
        };
        if (s?.price !== undefined && s?.price !== null && String(s.price) !== '') {
          const sp = Number(s.price);
          if (Number.isFinite(sp) && sp >= 0) entry.price = sp;
        }
        const ssku = typeof s?.sku === 'string' ? s.sku.trim().slice(0, 64) : '';
        if (ssku) entry.sku = ssku;
        return entry;
      })
      .filter((item): item is NonNullable<typeof item> => item !== null);
    if (cleanSizes.length > 0) base.sizes = cleanSizes;
  }

  if (Array.isArray(p.colors)) {
    const cleanColors = p.colors
      .slice(0, 20)
      .map((c, cIdx) => {
        const name = String(c?.name || '').trim().slice(0, 40);
        const hexRaw = String(c?.hex || '#0F172A').trim();
        const hex = /^#[0-9a-fA-F]{6}$/.test(hexRaw) ? hexRaw : '#0F172A';
        if (!name) return null;
        const entry: { id: string; name: string; hex: string; price?: number; sku?: string } = {
          id: String(c?.id || `clr_${cIdx}_${Date.now()}`).replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 64),
          name,
          hex,
        };
        if (c?.price !== undefined && c?.price !== null && String(c.price) !== '') {
          const cp = Number(c.price);
          if (Number.isFinite(cp) && cp >= 0) entry.price = cp;
        }
        const csku = typeof c?.sku === 'string' ? c.sku.trim().slice(0, 64) : '';
        if (csku) entry.sku = csku;
        return entry;
      })
      .filter((item): item is NonNullable<typeof item> => item !== null);
    if (cleanColors.length > 0) base.colors = cleanColors;
  }

  if (Array.isArray(p.specs)) {
    const cleanSpecs = p.specs
      .slice(0, 15)
      .map((sp) => {
        const label = String(sp?.label || '').trim().slice(0, 60);
        const value = String(sp?.value || '').trim().slice(0, 120);
        if (!label || !value) return null;
        return { label, value };
      })
      .filter((item): item is NonNullable<typeof item> => item !== null);
    if (cleanSpecs.length > 0) base.specs = cleanSpecs;
  }

  return base;
};

const sanitizeId = (id: string, prefix: string): string => {
  const cleaned = id.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 128);
  return cleaned || `${prefix}_${Date.now()}`;
};

const toStoreSummary = (raw: Record<string, unknown>, scenes: StoreSection[]): Shop => ({
  id: String(raw.id || ''),
  ownerId: String(raw.ownerId || ''),
  name: String(raw.name || 'متجر جديد'),
  type: String(raw.type || 'عام'),
  platform: (raw.platform as PlatformType) || 'custom',
  storeDomain: String(raw.storeDomain || ''),
  currency: (raw.currency as CurrencyCode) || 'EGP',
  accentColor: String(raw.accentColor || '#0F172A'),
  displayMode: normalizeDisplayMode(raw.displayMode),
  bundleDiscountPct: normalizeBundleDiscountPct(raw.bundleDiscountPct),
  coverImage: String(raw.coverImageUrl || scenes[0]?.image || ''),
  isPublished: Boolean(raw.isPublished),
  sceneCount: Number(raw.sceneCount ?? scenes.length),
  productCount: Number(
    raw.productCount ?? scenes.reduce((acc, s) => acc + s.products.length, 0)
  ),
  sections: scenes,
});

const toScene = (raw: Record<string, unknown>): StoreSection => {
  const products = Array.isArray(raw.products)
    ? raw.products.slice(0, 40).map((item, idx) => sanitizeSceneProduct(item as Partial<Product>, idx))
    : [];
  return {
    id: String(raw.id || ''),
    name: String(raw.name || 'قسم'),
    summary: String(raw.summary || ''),
    image: String(raw.imageUrl || ''),
    orderIndex: Number(raw.orderIndex ?? 0),
    products,
  };
};

export async function listMerchantStores(uid: string): Promise<Shop[]> {
  const storesPath = 'stores';
  try {
    const q = query(
      collection(db, storesPath),
      where('ownerId', '==', uid),
      limit(25)
    );
    const snap = await getDocs(q);
    const stores: Shop[] = [];
    for (const docSnap of snap.docs) {
      const scenes = await listStoreScenes(docSnap.id);
      stores.push(toStoreSummary(docSnap.data(), scenes));
    }
    return stores;
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, storesPath);
  }
}

export async function listStoreScenes(storeId: string): Promise<StoreSection[]> {
  const path = `stores/${storeId}/scenes`;
  try {
    const q = query(collection(db, 'stores', storeId, 'scenes'), limit(50));
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => toScene(d.data()))
      .sort((a, b) => a.orderIndex - b.orderIndex);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export interface CreateStoreInput {
  name: string;
  type: string;
  platform: PlatformType;
  storeDomain: string;
  currency: CurrencyCode;
  accentColor?: string;
  displayMode?: DisplayMode;
  bundleDiscountPct?: number;
  firstScene?: StoreSection;
}

export async function createStore(uid: string, input: CreateStoreInput): Promise<Shop> {
  const storeId = sanitizeId(`store_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`, 'store');
  const storePath = `stores/${storeId}`;
  const accentColor = /^#[0-9a-fA-F]{6}$/.test(input.accentColor || '')
    ? input.accentColor!
    : '#111111';
  const displayMode = normalizeDisplayMode(input.displayMode);
  const bundleDiscountPct = normalizeBundleDiscountPct(input.bundleDiscountPct);
  const scenes: StoreSection[] = input.firstScene
    ? [{ ...input.firstScene, id: sanitizeId(input.firstScene.id, 'sec'), orderIndex: 0 }]
    : [];
  const totalProducts = scenes.reduce((acc, s) => acc + s.products.length, 0);
  const coverImageUrl = (scenes[0]?.image || '').slice(0, 1024);

  try {
    await setDoc(doc(db, 'stores', storeId), {
      id: storeId,
      ownerId: uid,
      name: input.name.trim().slice(0, 120) || 'متجري التفاعلي',
      type: input.type.trim().slice(0, 80) || 'تجارة إلكترونية',
      platform: input.platform || 'custom',
      storeDomain: input.storeDomain.trim().slice(0, 255),
      currency: input.currency || 'EGP',
      accentColor,
      displayMode,
      bundleDiscountPct,
      coverImageUrl,
      isPublished: true,
      sceneCount: scenes.length,
      productCount: totalProducts,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, storePath);
  }

  for (let i = 0; i < scenes.length; i++) {
    await saveStoreScene(storeId, uid, { ...scenes[i], orderIndex: i });
  }

  await saveIntegrationConfig(storeId, uid, {
    webhookUrl: '',
    webhookSecret: '',
    autoSyncOnSave: false,
    platformStoreId: '',
    lastSyncAt: '',
    lastSyncStatus: 'لم تتم المزامنة بعد',
  });

  return {
    id: storeId,
    ownerId: uid,
    name: input.name.trim().slice(0, 120) || 'متجري التفاعلي',
    type: input.type.trim().slice(0, 80) || 'تجارة إلكترونية',
    platform: input.platform || 'custom',
    storeDomain: input.storeDomain.trim().slice(0, 255),
    currency: input.currency || 'EGP',
    accentColor,
    displayMode,
    bundleDiscountPct,
    coverImage: coverImageUrl,
    isPublished: true,
    sceneCount: scenes.length,
    productCount: totalProducts,
    sections: scenes,
  };
}

export async function updateStoreMeta(
  storeId: string,
  updates: {
    name: string;
    type: string;
    platform: PlatformType;
    storeDomain: string;
    currency: CurrencyCode;
    accentColor: string;
    displayMode?: DisplayMode;
    bundleDiscountPct?: number;
    coverImageUrl: string;
    isPublished: boolean;
    sceneCount: number;
    productCount: number;
  }
): Promise<void> {
  const path = `stores/${storeId}`;
  try {
    const payload: Record<string, unknown> = {
      name: updates.name.trim().slice(0, 120) || 'متجري التفاعلي',
      type: updates.type.trim().slice(0, 80) || 'عام',
      platform: updates.platform,
      storeDomain: updates.storeDomain.trim().slice(0, 255),
      currency: updates.currency,
      accentColor: /^#[0-9a-fA-F]{6}$/.test(updates.accentColor)
        ? updates.accentColor
        : '#111111',
      displayMode: normalizeDisplayMode(updates.displayMode),
      coverImageUrl: updates.coverImageUrl.slice(0, 1024),
      isPublished: Boolean(updates.isPublished),
      sceneCount: Math.max(0, Math.min(100, Math.round(updates.sceneCount))),
      productCount: Math.max(0, Math.min(4000, Math.round(updates.productCount))),
      updatedAt: serverTimestamp(),
    };
    if (updates.bundleDiscountPct !== undefined) {
      payload.bundleDiscountPct = normalizeBundleDiscountPct(updates.bundleDiscountPct);
    }
    await updateDoc(doc(db, 'stores', storeId), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function saveStoreScene(
  storeId: string,
  uid: string,
  scene: StoreSection
): Promise<StoreSection> {
  const sceneId = sanitizeId(scene.id, 'sec');
  const path = `stores/${storeId}/scenes/${sceneId}`;
  const ref = doc(db, 'stores', storeId, 'scenes', sceneId);
  const products = scene.products.slice(0, 40).map((p, idx) => sanitizeSceneProduct(p, idx));
  const payloadBase = {
    id: sceneId,
    storeId,
    ownerId: uid,
    name: scene.name.trim().slice(0, 120) || 'مشهد تفاعلي',
    summary: (scene.summary || '').trim().slice(0, 500),
    imageUrl: scene.image.slice(0, 1024),
    orderIndex: Math.max(0, Math.min(1000, Math.round(scene.orderIndex))),
    products,
  };

  try {
    const existing = await getDoc(ref);
    if (!existing.exists()) {
      await setDoc(ref, {
        ...payloadBase,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      await updateDoc(ref, {
        name: payloadBase.name,
        summary: payloadBase.summary,
        imageUrl: payloadBase.imageUrl,
        orderIndex: payloadBase.orderIndex,
        products: payloadBase.products,
        updatedAt: serverTimestamp(),
      });
    }
    return {
      ...scene,
      id: sceneId,
      products,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function deleteStoreScene(storeId: string, sceneId: string): Promise<void> {
  const path = `stores/${storeId}/scenes/${sceneId}`;
  try {
    await deleteDoc(doc(db, 'stores', storeId, 'scenes', sceneId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function deleteStore(storeId: string): Promise<void> {
  const path = `stores/${storeId}`;
  try {
    const scenes = await getDocs(query(collection(db, 'stores', storeId, 'scenes'), limit(100)));
    for (const s of scenes.docs) {
      await deleteDoc(s.ref);
    }
    const catalog = await getDocs(query(collection(db, 'stores', storeId, 'catalog'), limit(200)));
    for (const c of catalog.docs) {
      await deleteDoc(c.ref);
    }
    await deleteDoc(doc(db, 'stores', storeId, 'private', 'integrations')).catch(() => {});
    await deleteDoc(doc(db, 'stores', storeId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function getIntegrationConfig(
  storeId: string,
  uid: string
): Promise<StoreIntegrationConfig> {
  const path = `stores/${storeId}/private/integrations`;
  try {
    const snap = await getDoc(doc(db, 'stores', storeId, 'private', 'integrations'));
    if (!snap.exists()) {
      return {
        storeId,
        ownerId: uid,
        webhookUrl: '',
        webhookSecret: '',
        autoSyncOnSave: false,
        platformStoreId: '',
        lastSyncAt: '',
        lastSyncStatus: 'لم تتم المزامنة بعد',
      };
    }
    const d = snap.data();
    return {
      storeId,
      ownerId: uid,
      webhookUrl: String(d.webhookUrl || ''),
      webhookSecret: String(d.webhookSecret || ''),
      autoSyncOnSave: Boolean(d.autoSyncOnSave),
      platformStoreId: String(d.platformStoreId || ''),
      lastSyncAt: String(d.lastSyncAt || ''),
      lastSyncStatus: String(d.lastSyncStatus || ''),
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export async function saveIntegrationConfig(
  storeId: string,
  uid: string,
  config: Omit<StoreIntegrationConfig, 'storeId' | 'ownerId'>
): Promise<void> {
  const path = `stores/${storeId}/private/integrations`;
  const ref = doc(db, 'stores', storeId, 'private', 'integrations');
  const payload = {
    webhookUrl: config.webhookUrl.trim().slice(0, 512),
    webhookSecret: config.webhookSecret.trim().slice(0, 128),
    autoSyncOnSave: Boolean(config.autoSyncOnSave),
    platformStoreId: config.platformStoreId.trim().slice(0, 128),
    lastSyncAt: config.lastSyncAt.slice(0, 64),
    lastSyncStatus: config.lastSyncStatus.slice(0, 80),
    updatedAt: serverTimestamp(),
  };

  try {
    const snap = await getDoc(ref);
    if (!snap.exists()) {
      await setDoc(ref, {
        storeId,
        ownerId: uid,
        ...payload,
      });
    } else {
      await updateDoc(ref, payload);
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function listCatalogProducts(storeId: string): Promise<CatalogProduct[]> {
  const path = `stores/${storeId}/catalog`;
  try {
    const q = query(collection(db, 'stores', storeId, 'catalog'), limit(100));
    const snap = await getDocs(q);
    return snap.docs.map((d) => {
      const r = d.data();
      return {
        id: String(r.id || d.id),
        storeId: String(r.storeId || storeId),
        ownerId: String(r.ownerId || ''),
        name: String(r.name || ''),
        price: Number(r.price || 0),
        sku: String(r.sku || ''),
        externalProductId: String(r.externalProductId || ''),
        productUrl: String(r.productUrl || ''),
        category: String(r.category || 'عام'),
        stockStatus: normalizeStock(r.stockStatus),
      };
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function upsertCatalogProduct(
  storeId: string,
  uid: string,
  item: Omit<CatalogProduct, 'id' | 'storeId' | 'ownerId'> & { id?: string }
): Promise<CatalogProduct> {
  const itemId = sanitizeId(
    item.id || `cat_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    'cat'
  );
  const path = `stores/${storeId}/catalog/${itemId}`;
  const ref = doc(db, 'stores', storeId, 'catalog', itemId);
  const clean: CatalogProduct = {
    id: itemId,
    storeId,
    ownerId: uid,
    name: item.name.trim().slice(0, 160) || 'منتج',
    price: Number.isFinite(Number(item.price)) && Number(item.price) >= 0 ? Number(item.price) : 0,
    sku: item.sku.trim().slice(0, 100),
    externalProductId: item.externalProductId.trim().slice(0, 128),
    productUrl: item.productUrl.trim().slice(0, 512),
    category: item.category.trim().slice(0, 80) || 'عام',
    stockStatus: normalizeStock(item.stockStatus),
  };

  try {
    const snap = await getDoc(ref);
    if (!snap.exists()) {
      await setDoc(ref, {
        ...clean,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      await updateDoc(ref, {
        name: clean.name,
        price: clean.price,
        sku: clean.sku,
        externalProductId: clean.externalProductId,
        productUrl: clean.productUrl,
        category: clean.category,
        stockStatus: clean.stockStatus,
        updatedAt: serverTimestamp(),
      });
    }
    return clean;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function deleteCatalogProduct(storeId: string, itemId: string): Promise<void> {
  const path = `stores/${storeId}/catalog/${itemId}`;
  try {
    await deleteDoc(doc(db, 'stores', storeId, 'catalog', itemId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export function subscribePublicStore(
  storeId: string,
  onUpdate: (shop: Shop | null) => void,
  onError: (err: unknown) => void
): () => void {
  const storeRef = doc(db, 'stores', storeId);
  const scenesQuery = query(collection(db, 'stores', storeId, 'scenes'), limit(50));

  let latestStore: Record<string, unknown> | null = null;
  let latestScenes: StoreSection[] = [];

  const emit = () => {
    if (!latestStore || latestStore.isPublished !== true) {
      onUpdate(null);
      return;
    }
    onUpdate(toStoreSummary(latestStore, latestScenes));
  };

  const unsubStore = onSnapshot(
    storeRef,
    (snap) => {
      latestStore = snap.exists() ? snap.data() : null;
      emit();
    },
    (error) => {
      onError(error);
    }
  );

  const unsubScenes = onSnapshot(
    scenesQuery,
    (snap) => {
      latestScenes = snap.docs
        .map((d) => toScene(d.data()))
        .sort((a, b) => a.orderIndex - b.orderIndex);
      emit();
    },
    (error) => {
      onError(error);
    }
  );

  return () => {
    unsubStore();
    unsubScenes();
  };
}
