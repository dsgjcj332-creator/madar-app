import React, { useEffect, useState } from 'react';
import {
  ArrowRight,
  ExternalLink,
  Eye,
  EyeOff,
  Loader2,
  Lock,
  ShieldCheck,
  User as UserIcon,
} from 'lucide-react';
import {
  ADMIN_USERNAME,
  FIREBASE_AUTH_PROVIDERS_URL,
  FIREBASE_PROJECT_ID,
  isAdminInitialized,
  mapFirebaseAuthError,
  resolveAdminIdentifierToEmail,
} from '../../services/firebase';

interface AdminAuthGateProps {
  platformName?: string;
  currentMerchantEmail?: string | null;
  onAdminLogin: (email: string, password: string) => Promise<void>;
  onAdminBootstrap: (password: string) => Promise<void>;
  onBack: () => void;
}

export const AdminAuthGate: React.FC<AdminAuthGateProps> = ({
  platformName = 'مدار',
  currentMerchantEmail,
  onAdminLogin,
  onAdminBootstrap,
  onBack,
}) => {
  const [checking, setChecking] = useState(true);
  const [setupMode, setSetupMode] = useState(false);
  const [alreadyInitialized, setAlreadyInitialized] = useState(false);

  const [username, setUsername] = useState(ADMIN_USERNAME);
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [needsEmailProvider, setNeedsEmailProvider] = useState(false);

  useEffect(() => {
    let active = true;
    void isAdminInitialized()
      .then((initialized) => {
        if (!active) return;
        setAlreadyInitialized(initialized);
        setSetupMode(!initialized);
      })
      .finally(() => {
        if (active) setChecking(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setNeedsEmailProvider(false);

    if (password.length < 6) {
      setError('يجب أن تتكون كلمة المرور من 6 أحرف على الأقل.');
      return;
    }

    if (setupMode) {
      if (password !== confirmPassword) {
        setError('كلمتا المرور غير متطابقتين.');
        return;
      }
      setSubmitting(true);
      try {
        await onAdminBootstrap(password);
      } catch (err) {
        const code =
          typeof err === 'object' && err !== null && 'code' in err
            ? String((err as { code?: unknown }).code || '')
            : '';
        if (code === 'auth/operation-not-allowed') {
          setNeedsEmailProvider(true);
        }
        setError(mapFirebaseAuthError(err));
      } finally {
        setSubmitting(false);
      }
      return;
    }

    const identifier = username.trim();
    if (!identifier) {
      setError('يرجى إدخال اسم المستخدم أو البريد الإلكتروني.');
      return;
    }

    const email = resolveAdminIdentifierToEmail(identifier);
    setSubmitting(true);
    try {
      await onAdminLogin(email, password);
    } catch (err) {
      const code =
        typeof err === 'object' && err !== null && 'code' in err
          ? String((err as { code?: unknown }).code || '')
          : '';
      if (code === 'auth/operation-not-allowed') {
        setNeedsEmailProvider(true);
      }
      setError(mapFirebaseAuthError(err));
    } finally {
      setSubmitting(false);
    }
  };

  if (checking) {
    return (
      <div className="min-h-screen bg-slate-950 flex items-center justify-center gap-2.5 text-slate-300 text-sm">
        <Loader2 size={20} className="animate-spin text-blue-500" />
        <span>جاري تجهيز بوابة الإدارة العامة...</span>
      </div>
    );
  }

  return (
    <div dir="rtl" className="min-h-screen bg-slate-950 flex items-center justify-center p-5">
      <div className="w-full max-w-md bg-white border border-slate-200 rounded-2xl p-6 sm:p-8 shadow-2xl space-y-5">
        <div className="space-y-2 text-center">
          <div className="w-12 h-12 rounded-xl bg-slate-900 text-white flex items-center justify-center mx-auto">
            <ShieldCheck size={24} />
          </div>
          <h1 className="text-xl font-extrabold text-slate-900">
            {setupMode ? 'تفعيل حساب المدير العام' : 'تسجيل دخول الإدارة العامة'}
          </h1>
          <p className="text-xs text-slate-600 leading-relaxed max-w-sm mx-auto">
            {setupMode
              ? `أول تشغيل للإدارة العامة في ${platformName}. اختر كلمة مرور قوية لحساب «admin» لحماية لوحة التحكم، وسيتم قفل شاشة التفعيل تلقائياً بعدها.`
              : `بوابة مستقلة لإدارة منصة ${platformName} بالكامل ومنفصلة عن حسابات التجار.`}
          </p>
        </div>

        {currentMerchantEmail && (
          <div className="px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-[11px] text-slate-600 leading-relaxed text-center">
            الجلسة الحالية: <span className="font-bold text-slate-900">{currentMerchantEmail}</span> (تاجر). تسجيل الدخول هنا سيبدّل الجلسة إلى الإدارة العامة.
          </div>
        )}

        {error && (
          <div className="p-3 bg-red-50 border border-red-200 rounded-xl text-xs text-red-700 leading-relaxed font-medium space-y-2">
            <p>{error}</p>
            {needsEmailProvider && (
              <a
                href={FIREBASE_AUTH_PROVIDERS_URL}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1.5 font-bold text-red-900 underline underline-offset-4"
              >
                <span>فتح إعدادات Email/Password لمشروع {FIREBASE_PROJECT_ID}</span>
                <ExternalLink size={12} />
              </a>
            )}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-3.5" noValidate>
          <div className="space-y-1.5">
            <label htmlFor="admin-username" className="block text-xs font-bold text-slate-700">
              اسم المستخدم
            </label>
            <div className="relative">
              <UserIcon
                size={16}
                className="absolute right-3.5 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none"
              />
              <input
                id="admin-username"
                type="text"
                dir="ltr"
                readOnly={setupMode}
                autoComplete="username"
                value={setupMode ? ADMIN_USERNAME : username}
                onChange={(e) => setUsername(e.target.value)}
                placeholder="admin"
                className={`w-full pr-10 pl-3.5 py-2.5 text-sm text-right border border-slate-200 rounded-xl font-mono-code transition-colors ${
                  setupMode
                    ? 'bg-slate-100 text-slate-700 font-bold cursor-not-allowed'
                    : 'bg-slate-50 text-slate-900 focus:bg-white focus:outline-none focus:ring-2 focus:ring-slate-900/15 focus:border-slate-900'
                }`}
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <label htmlFor="admin-password" className="block text-xs font-bold text-slate-700">
              {setupMode ? 'تعيين كلمة المرور' : 'كلمة المرور'}
            </label>
            <div className="relative">
              <Lock
                size={16}
                className="absolute right-3.5 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none"
              />
              <input
                id="admin-password"
                type={showPassword ? 'text' : 'password'}
                dir="ltr"
                autoComplete={setupMode ? 'new-password' : 'current-password'}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="••••••••"
                className="w-full pr-10 pl-10 py-2.5 text-sm text-right bg-slate-50 border border-slate-200 rounded-xl text-slate-900 placeholder:text-slate-400 focus:bg-white focus:outline-none focus:ring-2 focus:ring-slate-900/15 focus:border-slate-900 transition-colors"
              />
              <button
                type="button"
                onClick={() => setShowPassword((prev) => !prev)}
                aria-label={showPassword ? 'إخفاء كلمة المرور' : 'إظهار كلمة المرور'}
                className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                {showPassword ? <EyeOff size={16} /> : <Eye size={16} />}
              </button>
            </div>
          </div>

          {setupMode && (
            <div className="space-y-1.5">
              <label htmlFor="admin-confirm" className="block text-xs font-bold text-slate-700">
                تأكيد كلمة المرور
              </label>
              <div className="relative">
                <Lock
                  size={16}
                  className="absolute right-3.5 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none"
                />
                <input
                  id="admin-confirm"
                  type={showPassword ? 'text' : 'password'}
                  dir="ltr"
                  autoComplete="new-password"
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  placeholder="••••••••"
                  className="w-full pr-10 pl-3.5 py-2.5 text-sm text-right bg-slate-50 border border-slate-200 rounded-xl text-slate-900 placeholder:text-slate-400 focus:bg-white focus:outline-none focus:ring-2 focus:ring-slate-900/15 focus:border-slate-900 transition-colors"
                />
              </div>
            </div>
          )}

          <button
            type="submit"
            disabled={submitting}
            className="w-full py-3 px-4 bg-slate-900 hover:bg-slate-800 text-white rounded-xl text-sm font-bold inline-flex items-center justify-center gap-2 transition-colors disabled:opacity-60 cursor-pointer"
          >
            {submitting && <Loader2 size={16} className="animate-spin" />}
            <span>{setupMode ? 'إنشاء حساب admin والدخول' : 'دخول الإدارة العامة'}</span>
          </button>
        </form>

        {!alreadyInitialized && (
          <div className="text-center text-xs text-slate-500">
            <button
              type="button"
              onClick={() => {
                setSetupMode((prev) => !prev);
                setError('');
              }}
              className="font-bold text-slate-800 hover:underline underline-offset-4 cursor-pointer"
            >
              {setupMode ? 'أنشأت كلمة المرور مسبقاً؟ تسجيل الدخول' : 'العودة لتفعيل حساب admin'}
            </button>
          </div>
        )}

        <div className="text-center pt-1 border-t border-slate-100">
          <button
            type="button"
            onClick={onBack}
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-500 hover:text-slate-900 transition-colors cursor-pointer pt-2"
          >
            <ArrowRight size={14} />
            <span>{currentMerchantEmail ? 'العودة إلى لوحة التاجر' : 'العودة للصفحة الرئيسية'}</span>
          </button>
        </div>
      </div>
    </div>
  );
};
