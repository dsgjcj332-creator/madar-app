import {
  collection,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  type Timestamp,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from './firebase';
import { deleteStore, listStoreScenes } from './storeService';
import type {
  AdminUserRecord,
  CurrencyCode,
  DisplayMode,
  PlatformConfig,
  PlatformType,
  Shop,
  UserPlan,
  UserRole,
} from '../types';

export const DEFAULT_PLATFORM_CONFIG: PlatformConfig = {
  platformName: 'مدار',
  supportEmail: '',
  supportWhatsapp: '',
  allowRegistrations: true,
  announcementEnabled: false,
  announcementText: '',
  defaultPlan: 'starter',
};

const toDateOrNull = (value: unknown): Date | null => {
  if (!value || typeof value !== 'object') return null;
  const maybeTs = value as Partial<Timestamp>;
  if (typeof maybeTs.toDate === 'function') {
    return maybeTs.toDate();
  }
  return null;
};

const normalizePlan = (value: unknown): UserPlan => {
  if (value === 'growth' || value === 'enterprise' || value === 'starter') return value;
  return 'starter';
};

const normalizeDisplayMode = (value: unknown): DisplayMode => {
  if (value === 'grid' || value === 'spotlight' || value === 'masonry') return value;
  return 'masonry';
};

export async function getPlatformConfig(): Promise<PlatformConfig> {
  try {
    const snap = await getDoc(doc(db, 'platform_config', 'global'));
    if (!snap.exists()) return { ...DEFAULT_PLATFORM_CONFIG };
    const d = snap.data();
    return {
      platformName: String(d.platformName || 'مدار').slice(0, 80),
      supportEmail: String(d.supportEmail || '').slice(0, 254),
      supportWhatsapp: String(d.supportWhatsapp || '').slice(0, 32),
      allowRegistrations: d.allowRegistrations !== false,
      announcementEnabled: Boolean(d.announcementEnabled),
      announcementText: String(d.announcementText || '').slice(0, 300),
      defaultPlan: normalizePlan(d.defaultPlan),
    };
  } catch {
    return { ...DEFAULT_PLATFORM_CONFIG };
  }
}

export async function savePlatformConfig(config: PlatformConfig): Promise<PlatformConfig> {
  const path = 'platform_config/global';
  const clean: PlatformConfig = {
    platformName: config.platformName.trim().slice(0, 80) || 'مدار',
    supportEmail: config.supportEmail.trim().slice(0, 254),
    supportWhatsapp: config.supportWhatsapp.trim().slice(0, 32),
    allowRegistrations: Boolean(config.allowRegistrations),
    announcementEnabled: Boolean(config.announcementEnabled),
    announcementText: config.announcementText.trim().slice(0, 300),
    defaultPlan: normalizePlan(config.defaultPlan),
  };

  try {
    await setDoc(doc(db, 'platform_config', 'global'), {
      ...clean,
      updatedAt: serverTimestamp(),
    });
    return clean;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function listAllUsers(): Promise<AdminUserRecord[]> {
  const path = 'users';
  try {
    const snap = await getDocs(query(collection(db, path), limit(200)));
    return snap.docs
      .map((docSnap) => {
        const d = docSnap.data();
        return {
          uid: String(d.uid || docSnap.id),
          email: String(d.email || ''),
          displayName: String(d.displayName || 'مستخدم'),
          photoURL: String(d.photoURL || ''),
          plan: normalizePlan(d.plan),
          role: (d.role === 'admin' ? 'admin' : 'merchant') as UserRole,
          provider: String(d.provider || 'google.com'),
          createdAt: toDateOrNull(d.createdAt),
          updatedAt: toDateOrNull(d.updatedAt),
        };
      })
      .sort((a, b) => (b.createdAt?.getTime() || 0) - (a.createdAt?.getTime() || 0));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function updateUserAdminFields(
  uid: string,
  updates: { plan?: UserPlan; role?: UserRole }
): Promise<void> {
  const path = `users/${uid}`;
  const payload: Record<string, unknown> = {
    updatedAt: serverTimestamp(),
  };
  if (updates.plan) payload.plan = normalizePlan(updates.plan);
  if (updates.role) payload.role = updates.role === 'admin' ? 'admin' : 'merchant';

  try {
    await updateDoc(doc(db, 'users', uid), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function listAllStores(): Promise<Shop[]> {
  const path = 'stores';
  try {
    const snap = await getDocs(query(collection(db, path), limit(200)));
    return snap.docs.map((docSnap) => {
      const raw = docSnap.data();
      return {
        id: String(raw.id || docSnap.id),
        ownerId: String(raw.ownerId || ''),
        name: String(raw.name || 'متجر جديد'),
        type: String(raw.type || 'عام'),
        platform: (raw.platform as PlatformType) || 'custom',
        storeDomain: String(raw.storeDomain || ''),
        currency: (raw.currency as CurrencyCode) || 'EGP',
        accentColor: String(raw.accentColor || '#0F172A'),
        displayMode: normalizeDisplayMode(raw.displayMode),
        coverImage: String(raw.coverImageUrl || ''),
        isPublished: Boolean(raw.isPublished),
        sceneCount: Number(raw.sceneCount ?? 0),
        productCount: Number(raw.productCount ?? 0),
        sections: [],
      };
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function adminToggleStorePublish(
  storeId: string,
  isPublished: boolean
): Promise<void> {
  const path = `stores/${storeId}`;
  try {
    await updateDoc(doc(db, 'stores', storeId), {
      isPublished: Boolean(isPublished),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function adminLoadStoreWithScenes(store: Shop): Promise<Shop> {
  const sections = await listStoreScenes(store.id);
  return { ...store, sections };
}

export async function adminDeleteStore(storeId: string): Promise<void> {
  await deleteStore(storeId);
}
