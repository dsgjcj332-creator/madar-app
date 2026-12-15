import type { CatalogProduct, CurrencyCode, Product } from "../types";
import { getDownloadURL, ref, uploadString } from 'firebase/storage';
import { auth, storage } from "./firebase";

const compressImage = (file: File, maxWidth = 1600, quality = 0.85): Promise<string> => {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.readAsDataURL(file);
    reader.onload = (event) => {
      const img = new Image();
      img.src = event.target?.result as string;
      img.onload = () => {
        const canvas = document.createElement('canvas');
        let width = img.width;
        let height = img.height;

        if (width > maxWidth) {
          height = Math.round((height * maxWidth) / width);
          width = maxWidth;
        }

        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        ctx?.drawImage(img, 0, 0, width, height);

        const dataUrl = canvas.toDataURL('image/jpeg', quality);
        const base64 = dataUrl.split(',')[1];
        resolve(base64);
      };
      img.onerror = (err) => reject(err);
    };
    reader.onerror = (error) => reject(error);
  });
};

export const fileToBase64 = async (file: File): Promise<string> => {
  return await compressImage(file, 1600, 0.85);
};

const getAuthHeaders = async (): Promise<{ Authorization: string }> => {
  const user = auth.currentUser;
  if (!user) throw new Error('يرجى تسجيل الدخول للمتابعة.');
  return { Authorization: `Bearer ${await user.getIdToken()}` };
};

export const uploadSceneImage = async (base64Image: string): Promise<string> => {
  const user = auth.currentUser;
  if (!user) throw new Error('يرجى تسجيل الدخول لرفع الصورة.');

  const imageRef = ref(
    storage,
    `users/${user.uid}/scene-images/${crypto.randomUUID()}.jpg`
  );
  try {
    await uploadString(imageRef, base64Image, 'base64', {
      contentType: 'image/jpeg',
    });
    return getDownloadURL(imageRef);
  } catch (err) {
    // Firebase Storage bucket not provisioned (AI Studio projects ship
    // without one): fall back to an inline compressed data URL stored with
    // the scene document. Once Storage is enabled this path is bypassed.
    console.warn('Storage upload failed — using inline data URL fallback:', err);
    return await compressToDataUrl(base64Image, 1280, 0.75);
  }
};

/** Re-compress a raw base64 JPEG through canvas into a lighter data URL. */
const compressToDataUrl = (base64Image: string, maxWidth: number, quality: number): Promise<string> =>
  new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => {
      const canvas = document.createElement('canvas');
      let width = img.width;
      let height = img.height;
      if (width > maxWidth) {
        height = Math.round((height * maxWidth) / width);
        width = maxWidth;
      }
      canvas.width = width;
      canvas.height = height;
      canvas.getContext('2d')?.drawImage(img, 0, 0, width, height);
      resolve(canvas.toDataURL('image/jpeg', quality));
    };
    img.onerror = () => reject(new Error('تعذر ضغط الصورة.'));
    img.src = `data:image/jpeg;base64,${base64Image.split(',').pop() || base64Image}`;
  });

export const analyzeStoreImage = async (
  base64Image: string,
  options?: { currency?: CurrencyCode; storeType?: string }
): Promise<{ products: Product[]; summary: string }> => {
  const response = await fetch('/api/analyze-store', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...(await getAuthHeaders()),
    },
    body: JSON.stringify({
      base64Image,
      mimeType: 'image/jpeg',
      currency: options?.currency || 'SAR',
      storeType: options?.storeType || '',
    }),
  });

  const data = await response.json().catch(() => null);
  if (!response.ok) {
    const err = new Error(data?.error || "فشل في تحليل الصورة. يرجى المحاولة مرة أخرى.") as Error & {
      policyRejected?: boolean;
    };
    if (data?.policyRejected) {
      err.policyRejected = true;
    }
    throw err;
  }

  return {
    products: Array.isArray(data?.products) ? data.products : [],
    summary: typeof data?.summary === 'string' ? data.summary : "تم تحليل القسم بنجاح",
  };
};

export const dispatchWebhookSync = async (params: {
  storeId: string;
  webhookUrl: string;
  webhookSecret: string;
  event: string;
  payload: unknown;
}): Promise<{ delivered: boolean; statusCode: number; latencyMs: number; timestamp: string }> => {
  const response = await fetch('/api/webhooks/dispatch', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...(await getAuthHeaders()) },
    body: JSON.stringify(params),
  });
  const data = await response.json().catch(() => null);
  if (!response.ok) {
    throw new Error(data?.error || 'فشل إرسال حدث المزامنة.');
  }
  return data;
};

export interface CatalogAutoMatchItem {
  productId: string;
  catalogId: string;
  confidence: number;
  reason: string;
}

export const autoMatchCatalogProducts = async (
  products: Product[],
  catalog: CatalogProduct[]
): Promise<CatalogAutoMatchItem[]> => {
  const response = await fetch('/api/auto-match-catalog', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...(await getAuthHeaders()),
    },
    body: JSON.stringify({
      products: products.map((p) => ({
        id: p.id,
        name: p.name,
        category: p.category,
        price: p.price,
        sku: p.sku,
      })),
      catalog: catalog.map((c) => ({
        id: c.id,
        name: c.name,
        category: c.category,
        price: c.price,
        sku: c.sku,
      })),
    }),
  });

  const data = await response.json().catch(() => null);
  if (!response.ok) {
    throw new Error(data?.error || 'تعذر إتمام المطابقة الذكية مع الكتالوج.');
  }
  return Array.isArray(data?.matches) ? (data.matches as CatalogAutoMatchItem[]) : [];
};

export interface ImportedCatalogDraft {
  name: string;
  price: number;
  sku: string;
  externalProductId: string;
  productUrl: string;
  category: string;
  stockStatus: 'IN_STOCK' | 'LOW_STOCK' | 'OUT_OF_STOCK';
}

export const importCatalogFromUrl = async (
  storeUrl: string
): Promise<{ source: string; items: ImportedCatalogDraft[] }> => {
  const response = await fetch('/api/catalog/import-from-url', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...(await getAuthHeaders()),
    },
    body: JSON.stringify({ storeUrl }),
  });
  const data = await response.json().catch(() => null);
  if (!response.ok) {
    throw new Error(data?.error || 'تعذر استيراد المنتجات من الرابط.');
  }
  return {
    source: typeof data?.source === 'string' ? data.source : 'json',
    items: Array.isArray(data?.items) ? (data.items as ImportedCatalogDraft[]) : [],
  };
};


