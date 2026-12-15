import { useEffect, useRef, useState } from 'react';
import { CheckCircle2, Link2, Loader2, Store, TriangleAlert } from 'lucide-react';
import { doc, updateDoc } from 'firebase/firestore';
import { db } from '../../services/firebase';
import { listMerchantStores } from '../../services/storeService';
import type { User } from 'firebase/auth';

/**
 * Panel (رَي) → Madar SSO landing. The dashboard opens Madar with
 * ?token=<short-lived SSO JWT> minted by the panel backend (APPS_SSO_SECRET).
 * This page verifies it via the worker, then links the signed-in merchant's
 * store to the dashboard shop (panelShopId) — creating it on first launch.
 */
export function PanelSso({
  user,
  authReady,
  onOpenAuth,
}: {
  user: User | null;
  authReady: boolean;
  onOpenAuth: (mode: 'login' | 'register') => void;
}) {
  const token =
    typeof window !== 'undefined' ? new URLSearchParams(window.location.search).get('token') || '' : '';

  const [status, setStatus] = useState<'working' | 'error' | 'verified' | 'linking' | 'linked'>('working');
  const [error, setError] = useState('');
  const [link, setLink] = useState<{ shopId: string; shopName: string } | null>(null);
  const startedRef = useRef(false);

  useEffect(() => {
    if (startedRef.current) return;
    startedRef.current = true;
    (async () => {
      if (!token) {
        setStatus('error');
        setError('التوكن مفقود — افتح مدار من لوحة متجرك عبر زر «فتح التطبيق».');
        return;
      }
      try {
        const r = await fetch('/api/auth/sso-verify', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ token }),
        });
        const body: any = await r.json().catch(() => ({}));
        if (r.ok && body?.ok && body?.shopId) {
          setLink({ shopId: String(body.shopId), shopName: String(body.shopName || 'متجر من لوحة رَي') });
          setStatus('verified');
        } else {
          setStatus('error');
          setError(body?.error || 'تعذر إكمال الربط — حاول مرة أخرى من اللوحة.');
        }
      } catch {
        setStatus('error');
        setError('تعذر الاتصال بالخادم — تحقق من الشبكة وحاول مرة أخرى.');
      }
    })();
  }, [token]);

  // When the merchant signs in while a verified link is pending, attach the
  // panel shop to their first store (create it if they have none).
  useEffect(() => {
    if (status !== 'verified' || !user || !link) return;
    (async () => {
      setStatus('linking');
      try {
        const stores = await listMerchantStores(user.uid);
        let target = stores.find((s) => (s as any).panelShopId === link.shopId) || stores[0];
        if (!target) {
          const { createStore } = await import('../../services/storeService');
          target = await createStore(user.uid, {
            name: link.shopName,
            type: 'تجارة تفاعلية',
            platform: 'custom',
            storeDomain: '',
            currency: 'EGP',
            accentColor: '#111111',
            displayMode: 'masonry',
          });
        }
        await updateDoc(doc(db, 'stores', target.id), { panelShopId: link.shopId });
        setStatus('linked');
      } catch (err) {
        setStatus('error');
        setError('تعذر ربط المتجر بلوحة رَي — تأكد أن حسابك موثّق (البريد الإلكتروني) وحاول مرة أخرى.');
        console.warn('panel link failed:', err);
      }
    })();
  }, [status, user, link]);

  const step = (() => {
    if (status === 'working') return 'جارٍ التحقق من رابط الفتح…';
    if (status === 'verified' && !user) return authReady ? 'سجّل الدخول بحساب تاجر مدار لإتمام الربط بمتجرك' : 'جارٍ تجهيز الجلسة…';
    if (status === 'verified') return 'تم التحقق — جارٍ تجهيز الربط…';
    if (status === 'linking') return 'جارٍ ربط المتجر بلوحة رَي…';
    if (status === 'linked') return 'تم الربط بنجاح 🎉';
    return '';
  })();

  return (
    <div dir="rtl" className="min-h-screen bg-slate-50 flex items-center justify-center px-4">
      <div className="w-full max-w-md rounded-2xl border border-slate-100 bg-white p-8 text-center shadow-sm">
        <div className={`mx-auto mb-4 w-14 h-14 rounded-2xl flex items-center justify-center ${status === 'error' ? 'bg-red-50 text-red-600' : status === 'linked' ? 'bg-emerald-50 text-emerald-600' : 'bg-indigo-50 text-indigo-600'}`}>
          {status === 'error' ? <TriangleAlert className="w-7 h-7" /> : status === 'linked' ? <CheckCircle2 className="w-7 h-7" /> : status === 'verified' ? <Link2 className="w-7 h-7" /> : <Store className="w-7 h-7" />}
        </div>
        <h1 className="text-xl font-extrabold text-slate-900 mb-1">مدار</h1>
        <p className="text-sm text-slate-500 mb-6">تسجيل الدخول من لوحة المتجر</p>

        {status === 'error' ? (
          <div className="rounded-xl bg-red-50 border border-red-100 px-4 py-3 text-sm font-bold text-red-700">{error}</div>
        ) : (
          <div className="space-y-4">
            {link && (
              <div className="rounded-xl bg-slate-50 border border-slate-100 px-4 py-3 text-sm">
                <span className="text-slate-500">المتجر من اللوحة: </span>
                <span className="font-extrabold text-slate-900">{link.shopName}</span>
              </div>
            )}
            <div className="flex items-center justify-center gap-2 text-sm text-slate-500">
              {status !== 'linked' && <Loader2 className="w-4 h-4 animate-spin text-indigo-600" />}
              <span>{step}</span>
            </div>
            {status === 'verified' && !user && authReady && (
              <button
                onClick={() => onOpenAuth('login')}
                className="w-full rounded-xl bg-indigo-600 text-white text-sm font-extrabold px-4 py-3 hover:bg-indigo-700"
              >
                تسجيل الدخول / إنشاء حساب تاجر
              </button>
            )}
            {status === 'linked' && (
              <a href="/" className="inline-block rounded-xl bg-indigo-600 text-white text-sm font-extrabold px-6 py-3 hover:bg-indigo-700">
                ابدأ إنشاء مشاهدك القابلة للتسوق
              </a>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
