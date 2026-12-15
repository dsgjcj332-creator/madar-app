import { initializeApp } from 'firebase/app';
import {
  createUserWithEmailAndPassword,
  getAuth,
  GoogleAuthProvider,
  sendEmailVerification,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
  updateProfile,
  type ActionCodeSettings,
  type User,
} from 'firebase/auth';
import {
  doc,
  getDoc,
  getDocFromServer,
  getFirestore,
  serverTimestamp,
  setDoc,
  updateDoc,
  writeBatch,
} from 'firebase/firestore';
import { getStorage } from 'firebase/storage';
import firebaseConfig from '../firebase-applet-config.json';
import type { UserPlan, UserProfile, UserRole } from '../types';

export const ADMIN_USERNAME = 'admin';
export const DEDICATED_ADMIN_EMAIL = 'admin@madar.app';
export const FIREBASE_PROJECT_ID = firebaseConfig.projectId;
export const FIREBASE_AUTH_PROVIDERS_URL = `https://console.firebase.google.com/project/${firebaseConfig.projectId}/authentication/providers`;

// Previous merchant owner email explicitly kept as a merchant account
const DEMOTE_TO_MERCHANT_EMAIL = 'dsgjcj332@gmail.com';

const app = initializeApp(firebaseConfig);
export const db = getFirestore(app, firebaseConfig.firestoreDatabaseId);
export const auth = getAuth(app);
export const storage = getStorage(app);
const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({ prompt: 'select_account' });

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

export async function testConnection(): Promise<void> {
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Please check your Firebase configuration.');
    }
  }
}

void testConnection();

export function resolveAdminIdentifierToEmail(input: string): string {
  const clean = input.trim().toLowerCase();
  if (clean === ADMIN_USERNAME) return DEDICATED_ADMIN_EMAIL;
  return clean;
}

export function isDedicatedAdminEmail(email?: string | null): boolean {
  return (email || '').trim().toLowerCase() === DEDICATED_ADMIN_EMAIL;
}

export function isProfileAdmin(profile: UserProfile | null): boolean {
  return profile?.role === 'admin';
}

/** Verification links bounce the merchant back to the app origin after the
 *  oob code is applied, instead of a bare Firebase hosting page. */
function verificationActionCodeSettings(): ActionCodeSettings {
  const origin =
    typeof window !== 'undefined' && window.location?.origin
      ? window.location.origin
      : 'https://madar-app.mnmknk-eg.workers.dev';
  return { url: `${origin}/`, handleCodeInApp: false };
}

/** Used by the dedicated-admin bootstrap only: verification stays a hard gate
 *  there, so the session is cleared until the admin email is confirmed. */
async function sendVerificationAndSignOut(user: User): Promise<void> {
  try {
    await sendEmailVerification(user, verificationActionCodeSettings());
  } catch (error) {
    await signOut(auth);
    throw error;
  }
  await signOut(auth);
}

export async function isAdminInitialized(): Promise<boolean> {
  try {
    const snap = await getDoc(doc(db, 'platform_config', 'admin_status'));
    return snap.exists() && snap.data()?.initialized === true;
  } catch {
    return false;
  }
}

export async function bootstrapDedicatedAdmin(password: string): Promise<{
  user: User;
  profile: UserProfile;
}> {
  let firebaseUser: User;
  try {
    const cred = await createUserWithEmailAndPassword(auth, DEDICATED_ADMIN_EMAIL, password);
    firebaseUser = cred.user;
    await updateProfile(firebaseUser, { displayName: 'المدير العام' }).catch(() => {});
  } catch (err) {
    const code =
      typeof err === 'object' && err !== null && 'code' in err
        ? String((err as { code?: unknown }).code || '')
        : '';
    if (code === 'auth/email-already-in-use') {
      const cred = await signInWithEmailAndPassword(auth, DEDICATED_ADMIN_EMAIL, password);
      firebaseUser = cred.user;
    } else {
      throw err;
    }
  }

  if (!firebaseUser.emailVerified) {
    await sendVerificationAndSignOut(firebaseUser);
    const error = new Error('تم إرسال رابط تحقق إلى بريد المدير. أكّد البريد ثم أعد تسجيل الدخول لإكمال الإعداد.') as Error & {
      code: string;
    };
    error.code = 'auth/admin-email-verification-required';
    throw error;
  }

  const profile = await claimDedicatedAdminRole(firebaseUser);
  return { user: firebaseUser, profile };
}

export async function claimDedicatedAdminRole(user: User): Promise<UserProfile> {
  if (!user.emailVerified) {
    const error = new Error('يجب تأكيد بريد المدير قبل تفعيل صلاحية الإدارة.') as Error & {
      code: string;
    };
    error.code = 'auth/admin-email-verification-required';
    throw error;
  }

  const userRef = doc(db, 'users', user.uid);
  const statusRef = doc(db, 'platform_config', 'admin_status');
  const [userSnap, statusSnap] = await Promise.all([getDoc(userRef), getDoc(statusRef)]);

  if (!statusSnap.exists() && isDedicatedAdminEmail(user.email)) {
    const batch = writeBatch(db);
    if (!userSnap.exists()) {
      batch.set(userRef, {
        uid: user.uid,
        email: DEDICATED_ADMIN_EMAIL,
        displayName: 'المدير العام',
        photoURL: '',
        plan: 'starter' as UserPlan,
        role: 'admin' as UserRole,
        provider: 'password',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      batch.update(userRef, {
        email: DEDICATED_ADMIN_EMAIL,
        displayName: 'المدير العام',
        photoURL: '',
        provider: 'password',
        role: 'admin' as UserRole,
        updatedAt: serverTimestamp(),
      });
    }
    batch.set(statusRef, {
      initialized: true,
      updatedAt: serverTimestamp(),
    });
    await batch.commit();
    return {
      uid: user.uid,
      email: DEDICATED_ADMIN_EMAIL,
      displayName: 'المدير العام',
      photoURL: '',
      plan: 'starter',
      role: 'admin',
      provider: 'password',
    };
  }

  return upsertUserProfile(user, 'المدير العام');
}

export function mapFirebaseAuthError(error: unknown): string {
  const code =
    typeof error === 'object' && error !== null && 'code' in error
      ? String((error as { code?: unknown }).code || '')
      : '';

  switch (code) {
    case 'auth/invalid-credential':
    case 'auth/wrong-password':
    case 'auth/user-not-found':
      return 'اسم المستخدم / البريد الإلكتروني أو كلمة المرور غير صحيحة.';
    case 'auth/invalid-email':
      return 'صيغة البريد الإلكتروني غير صحيحة.';
    case 'auth/email-already-in-use':
      return 'هذا الحساب مسجّل بالفعل. استخدم نموذج تسجيل الدخول.';
    case 'auth/weak-password':
      return 'كلمة المرور ضعيفة جداً. يجب أن تتكون من 6 أحرف على الأقل.';
    case 'auth/admin-email-verification-required':
    case 'auth/email-verification-required':
      return error instanceof Error
        ? error.message
        : 'أكد بريدك الإلكتروني ثم سجّل الدخول مرة أخرى.';
    case 'auth/too-many-requests':
      return 'تم تجاوز عدد المحاولات المسموح بها. يرجى الانتظار قليلاً ثم المحاولة مجدداً.';
    case 'auth/operation-not-allowed':
      return 'خيار الدخول بالبريد وكلمة المرور (Email/Password) غير مفعّل بعد في Firebase Console. فعّله من Authentication > Sign-in method ثم أعد المحاولة.';
    case 'auth/popup-closed-by-user':
      return 'تم إغلاق نافذة تسجيل الدخول عبر Google قبل إتمام العملية.';
    case 'auth/popup-blocked':
      return 'المتصفح منع نافذة Google المنبثقة. يرجى السماح بالنوافذ المنبثقة والمحاولة مجدداً.';
    case 'auth/network-request-failed':
      return 'تعذر الاتصال بالشبكة. تحقق من الإنترنت وحاول مرة أخرى.';
    default:
      if (error instanceof Error && error.message) {
        return error.message;
      }
      return 'تعذر إتمام عملية تسجيل الدخول. يرجى المحاولة مجدداً.';
  }
}

export async function signInWithGoogle(): Promise<User> {
  const cred = await signInWithPopup(auth, googleProvider);
  return cred.user;
}

export async function signInWithEmail(email: string, password: string): Promise<User> {
  const cred = await signInWithEmailAndPassword(auth, email.trim(), password);
  // No verification gate on login — see registerWithEmail. The dashboard
  // banner (and its resend action) covers nudging the merchant.
  return cred.user;
}

export async function registerWithEmail(
  displayName: string,
  email: string,
  password: string
): Promise<User> {
  const cleanName = displayName.trim().slice(0, 120);
  const cred = await createUserWithEmailAndPassword(auth, email.trim(), password);
  if (cleanName) {
    await updateProfile(cred.user, { displayName: cleanName }).catch(() => {});
  }
  // Verification is advisory, not a gate: the merchant enters the dashboard
  // right away (MerchantDashboard shows a dismissible banner until
  // emailVerified). Blocking sign-in on the firebaseapp.com action link
  // locked out merchants whose network resets that domain.
  await sendEmailVerification(cred.user, verificationActionCodeSettings()).catch(() => {});
  return cred.user;
}

export async function resetMerchantPassword(email: string): Promise<void> {
  await sendPasswordResetEmail(auth, email.trim());
}

export async function resendVerificationEmail(): Promise<void> {
  if (!auth.currentUser) return;
  await sendEmailVerification(auth.currentUser);
}

export async function signOutMerchant(): Promise<void> {
  await signOut(auth);
}

export async function upsertUserProfile(user: User, fallbackName?: string): Promise<UserProfile> {
  const path = `users/${user.uid}`;
  const ref = doc(db, 'users', user.uid);
  const safeEmail = (user.email || '').trim().slice(0, 254);
  const derivedName = (
    fallbackName?.trim() ||
    user.displayName?.trim() ||
    safeEmail.split('@')[0] ||
    'تاجر'
  ).slice(0, 120);
  const safePhoto = (user.photoURL || '').slice(0, 1024);
  const primaryProvider = (user.providerData?.[0]?.providerId || 'password').slice(0, 40);
  const mustBeMerchant = safeEmail.toLowerCase() === DEMOTE_TO_MERCHANT_EMAIL;

  try {
    const snap = await getDoc(ref);
    if (!snap.exists()) {
      const payload = {
        uid: user.uid,
        email: safeEmail,
        displayName: derivedName,
        photoURL: safePhoto,
        plan: 'starter' as UserPlan,
        role: 'merchant' as UserRole,
        provider: primaryProvider,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };
      await setDoc(ref, payload);
      return {
        uid: user.uid,
        email: safeEmail,
        displayName: derivedName,
        photoURL: safePhoto,
        plan: 'starter',
        role: 'merchant',
        provider: primaryProvider,
      };
    }

    const existing = snap.data() as {
      plan?: UserPlan;
      role?: UserRole;
      displayName?: string;
      photoURL?: string;
      provider?: string;
    };
    const finalName = (
      fallbackName?.trim() ||
      user.displayName?.trim() ||
      existing.displayName ||
      derivedName
    ).slice(0, 120);
    const finalPhoto = (safePhoto || existing.photoURL || '').slice(0, 1024);
    const resolvedRole: UserRole = mustBeMerchant
      ? 'merchant'
      : existing.role === 'admin'
      ? 'admin'
      : 'merchant';

    const updatePayload: Record<string, unknown> = {
      email: safeEmail,
      displayName: finalName,
      photoURL: finalPhoto,
      provider: primaryProvider || existing.provider || 'password',
      updatedAt: serverTimestamp(),
    };

    // Explicitly transition legacy dsgjcj332@gmail.com account back to pure merchant role
    if (mustBeMerchant && existing.role === 'admin') {
      updatePayload.role = 'merchant';
    }

    await updateDoc(ref, updatePayload);

    return {
      uid: user.uid,
      email: safeEmail,
      displayName: finalName,
      photoURL: finalPhoto,
      plan: existing.plan || 'starter',
      role: resolvedRole,
      provider: primaryProvider || existing.provider || 'password',
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}
