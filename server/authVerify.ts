import type { Request } from 'express';
import { readFirebaseConfig } from './config.ts';
import { decodeFirestoreDoc, type FirestoreRestValue } from './firestoreRest.ts';

const PUBLISHED_STORE_CACHE = new Map<string, { published: boolean; expiresAt: number }>();
const CACHE_TTL_MS = 60_000;

export const isValidSafeId = (value: unknown): value is string => {
  if (typeof value !== 'string') return false;
  if (!/^[a-zA-Z0-9_-]{1,128}$/.test(value)) return false;
  return value !== '__proto__' && value !== 'constructor' && value !== 'prototype';
};

const extractBearerToken = (req: Request): string | null => {
  const authHeader = String(req.headers.authorization || '').trim();
  if (!authHeader.toLowerCase().startsWith('bearer ')) return null;
  const token = authHeader.slice(7).trim();
  return token.length > 20 && token.length < 8192 ? token : null;
};

interface ConfigWithApiKey {
  projectId: string;
  firestoreDatabaseId?: string;
  apiKey?: string;
}

export interface VerifiedFirebaseUser {
  uid: string;
  idToken: string;
}

const readFullFirebaseConfig = (): ConfigWithApiKey | null => {
  return readFirebaseConfig() as ConfigWithApiKey | null;
};

export async function verifyFirebaseUser(req: Request): Promise<VerifiedFirebaseUser | null> {
  const idToken = extractBearerToken(req);
  if (!idToken) return null;

  const fb = readFullFirebaseConfig();
  if (!fb?.apiKey) return null;

  try {
    const resp = await fetch(
      `https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${encodeURIComponent(fb.apiKey)}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ idToken }),
        signal: AbortSignal.timeout(5000),
      }
    );
    if (!resp.ok) return null;
    const data = (await resp.json()) as {
      users?: Array<{ localId?: unknown; emailVerified?: boolean }>;
    };
    const user = data.users?.[0];
    const uid = user?.localId;
    if (!isValidSafeId(uid) || user?.emailVerified !== true) return null;
    return { uid, idToken };
  } catch {
    return null;
  }
}

export async function verifyStoreAccess(
  req: Request,
  storeId: string,
  verifiedUser?: VerifiedFirebaseUser
): Promise<{ authorized: boolean; uid?: string }> {
  if (!isValidSafeId(storeId)) return { authorized: false };
  const verified = verifiedUser ?? await verifyFirebaseUser(req);
  if (!verified) return { authorized: false };

  const fb = readFullFirebaseConfig();
  if (!fb?.projectId) return { authorized: false };

  const dbId = fb.firestoreDatabaseId || '(default)';
  const baseUrl = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(fb.projectId)}/databases/${encodeURIComponent(dbId)}/documents`;

  try {
    const storeResp = await fetch(`${baseUrl}/stores/${encodeURIComponent(storeId)}`, {
      headers: { Authorization: `Bearer ${verified.idToken}` },
      signal: AbortSignal.timeout(5000),
    });
    if (storeResp.ok) {
      const docJson = (await storeResp.json()) as { fields?: Record<string, FirestoreRestValue> };
      const store = decodeFirestoreDoc(docJson);
      if (store.ownerId === verified.uid) {
        return { authorized: true, uid: verified.uid };
      }
    }

    const userResp = await fetch(`${baseUrl}/users/${encodeURIComponent(verified.uid)}`, {
      headers: { Authorization: `Bearer ${verified.idToken}` },
      signal: AbortSignal.timeout(5000),
    });
    if (userResp.ok) {
      const userJson = (await userResp.json()) as { fields?: Record<string, FirestoreRestValue> };
      const userDoc = decodeFirestoreDoc(userJson);
      if (userDoc.role === 'admin') {
        return { authorized: true, uid: verified.uid };
      }
    }
  } catch {
    return { authorized: false };
  }

  return { authorized: false };
}

export async function isPublishedStoreFast(storeId: string): Promise<boolean> {
  if (!isValidSafeId(storeId)) return false;
  const now = Date.now();
  const cached = PUBLISHED_STORE_CACHE.get(storeId);
  if (cached && cached.expiresAt > now) {
    return cached.published;
  }

  const fb = readFullFirebaseConfig();
  if (!fb?.projectId) return false;

  const dbId = fb.firestoreDatabaseId || '(default)';
  const baseUrl = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(fb.projectId)}/databases/${encodeURIComponent(dbId)}/documents`;

  try {
    const resp = await fetch(`${baseUrl}/stores/${encodeURIComponent(storeId)}`, {
      signal: AbortSignal.timeout(4000),
    });
    let published = false;
    if (resp.ok) {
      const docJson = (await resp.json()) as { fields?: Record<string, FirestoreRestValue> };
      const decoded = decodeFirestoreDoc(docJson);
      published = decoded.isPublished === true;
    }
    if (PUBLISHED_STORE_CACHE.size > 500) {
      PUBLISHED_STORE_CACHE.clear();
    }
    PUBLISHED_STORE_CACHE.set(storeId, { published, expiresAt: now + CACHE_TTL_MS });
    return published;
  } catch {
    return false;
  }
}
