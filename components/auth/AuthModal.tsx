import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowRight,
  CheckCircle2,
  Eye,
  EyeOff,
  Loader2,
  Lock,
  Mail,
  ShieldCheck,
  User as UserIcon,
  X,
} from 'lucide-react';
import {
  mapFirebaseAuthError,
  resetMerchantPassword,
} from '../../services/firebase';
import { BrandMark } from '../common/BrandMark';
import { EthicalPolicyModal } from '../common/EthicalPolicyModal';

export type AuthMode = 'login' | 'register' | 'reset';

interface AuthModalProps {
  variant: 'modal' | 'page';
  initialMode?: AuthMode;
  platformName?: string;
  title?: string;
  subtitle?: string;
  isAdminGate?: boolean;
  allowRegistrations?: boolean;
  onClose?: () => void;
  onSecretAdminTrigger?: () => void;
  onEmailSignIn: (email: string, password: string) => Promise<void>;
  onEmailRegister: (name: string, email: string, password: string) => Promise<void>;
  onGoogleSignIn: () => Promise<void>;
}

const GoogleLogo: React.FC = () => (
  <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true" className="shrink-0">
    <path
      fill="#4285F4"
      d="M23.49 12.27c0-.79-.07-1.54-.2-2.27H12v4.3h6.45a5.52 5.52 0 0 1-2.39 3.62v3.01h3.87c2.26-2.08 3.56-5.15 3.56-8.66z"
    />
    <path
      fill="#34A853"
      d="M12 24c3.24 0 5.95-1.07 7.93-2.9l-3.87-3.01c-1.07.72-2.45 1.15-4.06 1.15-3.12 0-5.77-2.11-6.71-4.94H1.29v3.1A12 12 0 0 0 12 24z"
    />
    <path
      fill="#FBBC05"
      d="M5.29 14.3A7.22 7.22 0 0 1 4.91 12c0-.8.14-1.58.38-2.3V6.6H1.29a12 12 0 0 0 0 10.8l4-3.1z"
    />
    <path
      fill="#EA4335"
      d="M12 4.76c1.76 0 3.34.61 4.58 1.8l3.44-3.44C17.95 1.19 15.24 0 12 0A12 12 0 0 0 1.29 6.6l4 3.1c.94-2.83 3.59-4.94 6.71-4.94z"
    />
  </svg>
);

export const AuthModal: React.FC<AuthModalProps> = ({
  variant,
  initialMode = 'login',
  platformName = 'مدار',
  title,
  subtitle,
  isAdminGate = false,
  allowRegistrations = true,
  onClose,
  onSecretAdminTrigger,
  onEmailSignIn,
  onEmailRegister,
  onGoogleSignIn,
}) => {
  const [mode, setMode] = useState<AuthMode>(
    initialMode === 'register' && !allowRegistrations ? 'login' : initialMode
  );
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [googleLoading, setGoogleLoading] = useState(false);
  const [policyAccepted, setPolicyAccepted] = useState(false);
  const [policyModalOpen, setPolicyModalOpen] = useState(false);
  const [error, setError] = useState('');
  const [infoMessage, setInfoMessage] = useState('');
  const tapCountRef = useRef(0);
  const tapTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (tapTimerRef.current !== null) window.clearTimeout(tapTimerRef.current);
    };
  }, []);

  const handleLogoTap = () => {
    if (isAdminGate || !onSecretAdminTrigger) return;
    tapCountRef.current += 1;
    if (tapTimerRef.current !== null) window.clearTimeout(tapTimerRef.current);
    if (tapCountRef.current >= 5) {
      tapCountRef.current = 0;
      tapTimerRef.current = null;
      onSecretAdminTrigger();
      return;
    }
    tapTimerRef.current = window.setTimeout(() => {
      tapCountRef.current = 0;
      tapTimerRef.current = null;
    }, 2500);
  };

  useEffect(() => {
    setMode(initialMode === 'register' && !allowRegistrations ? 'login' : initialMode);
    setError('');
    setInfoMessage('');
  }, [initialMode, allowRegistrations]);

  useEffect(() => {
    if (variant !== 'modal' || !onClose) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [variant, onClose]);

  const switchMode = (next: AuthMode) => {
    setMode(next);
    setError('');
    setInfoMessage('');
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setInfoMessage('');

    const trimmedEmail = email.trim();
    if (!trimmedEmail) {
      setError('يرجى إدخال البريد الإلكتروني.');
      return;
    }

    if (mode === 'reset') {
      setSubmitting(true);
      try {
        await resetMerchantPassword(trimmedEmail);
        setInfoMessage('تم إرسال رابط إعادة تعيين كلمة المرور إلى بريدك الإلكتروني.');
      } catch (err) {
        setError(mapFirebaseAuthError(err));
      } finally {
        setSubmitting(false);
      }
      return;
    }

    if (password.length < 6) {
      setError('يجب أن تتكون كلمة المرور من 6 أحرف على الأقل.');
      return;
    }

    if (mode === 'register') {
      if (!allowRegistrations) {
        setError('التسجيل الجديد متوقف مؤقتاً من قبل الإدارة العامة.');
        return;
      }
      if (!fullName.trim()) {
        setError('يرجى إدخال الاسم الكامل أو اسم المتجر.');
        return;
      }
      if (password !== confirmPassword) {
        setError('كلمتا المرور غير متطابقتين.');
        return;
      }
      if (!policyAccepted) {
        setError('يرجى الموافقة على ميثاق المحتوى الملتزم وسياسة الاستخدام أولاً.');
        return;
      }
    }

    setSubmitting(true);
    try {
      if (mode === 'login') {
        await onEmailSignIn(trimmedEmail, password);
      } else {
        await onEmailRegister(fullName.trim(), trimmedEmail, password);
      }
    } catch (err) {
      setError(mapFirebaseAuthError(err));
    } finally {
      setSubmitting(false);
    }
  };

  const handleGoogle = async () => {
    setError('');
    setInfoMessage('');
    if (mode === 'register' && !policyAccepted) {
      setError('يرجى الموافقة على ميثاق المحتوى الملتزم قبل إنشاء الحساب.');
      return;
    }
    setGoogleLoading(true);
    try {
      await onGoogleSignIn();
    } catch (err) {
      setError(mapFirebaseAuthError(err));
    } finally {
      setGoogleLoading(false);
    }
  };

  const heading =
    mode === 'register'
      ? 'إنشاء حساب جديد'
      : mode === 'reset'
      ? 'استعادة كلمة المرور'
      : title || 'تسجيل الدخول';

  const description =
    mode === 'register'
      ? `أنشئ حسابك المجاني في ${platformName} وابدأ بتحويل صور منتجاتك إلى مشاهد تفاعلية.`
      : mode === 'reset'
      ? 'أدخل بريدك الإلكتروني وسنرسل لك رابطاً آمناً لتعيين كلمة مرور جديدة.'
      : subtitle || `ادخل إلى لوحة متجرك في ${platformName} لإدارة المشاهد والنقاط والربط.`;

  const card = (
    <div
      dir="rtl"
      className="relative w-full max-w-md bg-white border border-line rounded-2xl p-6 sm:p-8 shadow-xl shadow-ink/10 space-y-5"
    >
      {variant === 'modal' && onClose && (
        <button
          type="button"
          onClick={onClose}
          aria-label="إغلاق"
          className="absolute top-4 left-4 p-2 text-ink-subtle hover:text-ink hover:bg-canvas rounded-lg transition-colors cursor-pointer"
        >
          <X size={18} />
        </button>
      )}

      <div className="space-y-2 text-center">
        {isAdminGate ? (
          <div className="w-11 h-11 rounded-xl flex items-center justify-center mx-auto bg-ink text-white select-none">
            <ShieldCheck size={22} />
          </div>
        ) : (
          <div
            onClick={handleLogoTap}
            className="inline-flex items-center justify-center mx-auto select-none"
          >
            <BrandMark size={44} variant="dark" />
          </div>
        )}
        <h2 className="font-display text-xl font-bold text-ink">{heading}</h2>
        <p className="text-xs text-ink-muted leading-relaxed max-w-sm mx-auto">{description}</p>
      </div>

      {error && (
        <div className="p-3 bg-red-50 border border-red-200 rounded-xl text-xs text-red-700 leading-relaxed font-medium">
          {error}
        </div>
      )}

      {infoMessage && (
        <div className="p-3 bg-emerald-50 border border-emerald-200 rounded-xl text-xs text-emerald-800 leading-relaxed font-medium flex items-start gap-2">
          <CheckCircle2 size={15} className="shrink-0 mt-0.5 text-emerald-600" />
          <span>{infoMessage}</span>
        </div>
      )}

      <form onSubmit={handleSubmit} className="space-y-3.5" noValidate>
        {mode === 'register' && (
          <div className="space-y-1.5">
            <label htmlFor="auth-name" className="block text-xs font-bold text-slate-700">
              الاسم الكامل
            </label>
            <div className="relative">
              <UserIcon
                size={16}
                className="absolute right-3.5 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none"
              />
              <input
                id="auth-name"
                type="text"
                autoComplete="name"
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                placeholder="مثال: أحمد محمود"
                maxLength={120}
                className="w-full pr-10 pl-3.5 py-2.5 text-sm bg-surface border border-line rounded-xl text-ink placeholder:text-ink-subtle focus:bg-white focus:outline-none focus:ring-2 focus:ring-ink/10 focus:border-ink transition-colors"
              />
            </div>
          </div>
        )}

        <div className="space-y-1.5">
          <label htmlFor="auth-email" className="block text-xs font-bold text-slate-700">
            البريد الإلكتروني
          </label>
          <div className="relative">
            <Mail
              size={16}
              className="absolute right-3.5 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none"
            />
            <input
              id="auth-email"
              type="email"
              dir="ltr"
              autoComplete="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="name@example.com"
              maxLength={254}
              className="w-full pr-10 pl-3.5 py-2.5 text-sm text-right bg-surface border border-line rounded-xl text-ink placeholder:text-ink-subtle focus:bg-white focus:outline-none focus:ring-2 focus:ring-ink/10 focus:border-ink transition-colors"
            />
          </div>
        </div>

        {mode !== 'reset' && (
          <div className="space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <label htmlFor="auth-password" className="block text-xs font-bold text-slate-700">
                كلمة المرور
              </label>
              {mode === 'login' && (
                <button
                  type="button"
                  onClick={() => switchMode('reset')}
                  className="text-[11px] font-semibold text-ink hover:text-ink-muted cursor-pointer"
                >
                  نسيت كلمة المرور؟
                </button>
              )}
            </div>
            <div className="relative">
              <Lock
                size={16}
                className="absolute right-3.5 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none"
              />
              <input
                id="auth-password"
                type={showPassword ? 'text' : 'password'}
                dir="ltr"
                autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="••••••••"
                className="w-full pr-10 pl-10 py-2.5 text-sm text-right bg-surface border border-line rounded-xl text-ink placeholder:text-ink-subtle focus:bg-white focus:outline-none focus:ring-2 focus:ring-ink/10 focus:border-ink transition-colors"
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
        )}

        {mode === 'register' && (
          <>
            <div className="space-y-1.5">
              <label htmlFor="auth-confirm" className="block text-xs font-bold text-slate-700">
                تأكيد كلمة المرور
              </label>
              <div className="relative">
                <Lock
                  size={16}
                  className="absolute right-3.5 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none"
                />
                <input
                  id="auth-confirm"
                  type={showPassword ? 'text' : 'password'}
                  dir="ltr"
                  autoComplete="new-password"
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  placeholder="••••••••"
                  className="w-full pr-10 pl-3.5 py-2.5 text-sm text-right bg-surface border border-line rounded-xl text-ink placeholder:text-ink-subtle focus:bg-white focus:outline-none focus:ring-2 focus:ring-ink/10 focus:border-ink transition-colors"
                />
              </div>
            </div>

            <div className="p-3 bg-surface border border-line rounded-xl space-y-1.5">
              <label className="flex items-start gap-2.5 cursor-pointer text-xs text-ink-soft leading-relaxed">
                <input
                  type="checkbox"
                  checked={policyAccepted}
                  onChange={(e) => setPolicyAccepted(e.target.checked)}
                  className="mt-1 w-4 h-4 accent-ink rounded shrink-0"
                />
                <span>
                  أقرّ بالالتزام{' '}
                  <button
                    type="button"
                    onClick={() => setPolicyModalOpen(true)}
                    className="font-bold text-ink underline underline-offset-4 hover:text-ink-muted cursor-pointer"
                  >
                    بميثاق المحتوى الملتزم
                  </button>{' '}
                  وعدم نشر الملابس النسائية أو الصور غير المحتشمة أو السلع المحظورة.
                </span>
              </label>
            </div>
          </>
        )}

        <button
          type="submit"
          disabled={submitting || googleLoading}
          className="w-full py-2.5 px-4 text-white bg-ink hover:bg-ink-soft rounded-xl text-sm font-semibold inline-flex items-center justify-center gap-2 transition-colors disabled:opacity-60 cursor-pointer"
        >
          {submitting && <Loader2 size={16} className="animate-spin" />}
          <span>
            {mode === 'register'
              ? 'إنشاء حساب جديد'
              : mode === 'reset'
              ? 'إرسال رابط الاستعادة'
              : 'تسجيل الدخول'}
          </span>
        </button>
      </form>

      {/* Switch between Login / Register */}
      <div className="text-center text-xs text-slate-600">
        {mode === 'login' ? (
          allowRegistrations ? (
            <>
              ليس لديك حساب؟{' '}
              <button
                type="button"
                onClick={() => switchMode('register')}
                className="font-bold text-ink hover:text-ink-soft underline underline-offset-4 cursor-pointer"
              >
                تسجيل جديد
              </button>
            </>
          ) : (
            <span className="text-gold-600 font-medium">
              التسجيل الجديد مغلق مؤقتاً من الإدارة العامة.
            </span>
          )
        ) : (
          <>
            لديك حساب بالفعل؟{' '}
            <button
              type="button"
              onClick={() => switchMode('login')}
              className="font-bold text-ink hover:text-ink-soft underline underline-offset-4 cursor-pointer"
            >
              العودة لتسجيل الدخول
            </button>
          </>
        )}
      </div>

      {/* Divider + Google */}
      {mode !== 'reset' && (
        <>
          <div className="relative flex items-center py-0.5">
            <div className="flex-grow border-t border-slate-200" />
            <span className="shrink-0 mx-3 text-[11px] font-medium text-slate-400">
              أو المتابعة باستخدام
            </span>
            <div className="flex-grow border-t border-slate-200" />
          </div>

          <button
            type="button"
            disabled={submitting || googleLoading}
            onClick={() => void handleGoogle()}
            className="w-full py-2.5 px-4 bg-white hover:bg-slate-50 border border-slate-300 text-slate-800 rounded-xl text-sm font-bold inline-flex items-center justify-center gap-2.5 transition-colors disabled:opacity-60 cursor-pointer"
          >
            {googleLoading ? <Loader2 size={16} className="animate-spin" /> : <GoogleLogo />}
            <span>المتابعة بحساب Google</span>
          </button>
        </>
      )}

      {variant === 'page' && onClose && (
        <div className="text-center pt-1">
          <button
            type="button"
            onClick={onClose}
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-500 hover:text-slate-900 transition-colors cursor-pointer"
          >
            <ArrowRight size={14} />
            <span>العودة للصفحة الرئيسية</span>
          </button>
        </div>
      )}
    </div>
  );

  if (variant === 'page') {
    return (
      <div className="min-h-screen bg-white flex items-center justify-center p-5">
        {card}
        <EthicalPolicyModal
          open={policyModalOpen}
          platformName={platformName}
          onClose={() => setPolicyModalOpen(false)}
        />
      </div>
    );
  }

  return (
    <div
      className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-ink/55 backdrop-blur-xs overflow-y-auto"
      onClick={(e) => {
        if (e.target === e.currentTarget && onClose) onClose();
      }}
    >
      {card}
      <EthicalPolicyModal
        open={policyModalOpen}
        platformName={platformName}
        onClose={() => setPolicyModalOpen(false)}
      />
    </div>
  );
};
