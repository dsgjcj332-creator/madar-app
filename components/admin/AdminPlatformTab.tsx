import React from 'react';
import { Loader2, Save } from 'lucide-react';
import { FIREBASE_PROJECT_ID } from '../../services/firebase';
import type { PlatformConfig, UserPlan } from '../../types';

interface AdminPlatformTabProps {
  configDraft: PlatformConfig;
  savingConfig: boolean;
  onChange: React.Dispatch<React.SetStateAction<PlatformConfig>>;
  onSubmit: (e: React.FormEvent) => void;
}

export const AdminPlatformTab: React.FC<AdminPlatformTabProps> = ({
  configDraft,
  savingConfig,
  onChange,
  onSubmit,
}) => {
  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
      <form
        onSubmit={onSubmit}
        className="lg:col-span-8 bg-white border border-slate-200 rounded-2xl p-6 space-y-5"
      >
        <h2 className="text-base font-extrabold text-slate-900">الإعدادات العامة للمنصة</h2>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div className="space-y-1.5">
            <label className="block text-xs font-bold text-slate-700">اسم المنصة</label>
            <input
              type="text"
              value={configDraft.platformName}
              onChange={(e) => onChange((p) => ({ ...p, platformName: e.target.value }))}
              maxLength={80}
              className="w-full px-3.5 py-2.5 text-sm bg-slate-50 border border-slate-200 rounded-xl focus:bg-white focus:outline-none focus:border-blue-600"
            />
          </div>

          <div className="space-y-1.5">
            <label className="block text-xs font-bold text-slate-700">بريد الدعم الفني</label>
            <input
              type="email"
              dir="ltr"
              value={configDraft.supportEmail}
              onChange={(e) => onChange((p) => ({ ...p, supportEmail: e.target.value }))}
              placeholder="support@yourdomain.com"
              maxLength={254}
              className="w-full px-3.5 py-2.5 text-sm text-right bg-slate-50 border border-slate-200 rounded-xl focus:bg-white focus:outline-none focus:border-blue-600"
            />
          </div>

          <div className="space-y-1.5">
            <label className="block text-xs font-bold text-slate-700">
              رقم واتساب الدعم (بصيغة دولية)
            </label>
            <input
              type="text"
              dir="ltr"
              value={configDraft.supportWhatsapp}
              onChange={(e) => onChange((p) => ({ ...p, supportWhatsapp: e.target.value }))}
              placeholder="2010XXXXXXXX"
              maxLength={32}
              className="w-full px-3.5 py-2.5 text-sm text-right bg-slate-50 border border-slate-200 rounded-xl focus:bg-white focus:outline-none focus:border-blue-600"
            />
          </div>

          <div className="space-y-1.5">
            <label className="block text-xs font-bold text-slate-700">
              الباقة الافتراضية للتسجيل
            </label>
            <select
              value={configDraft.defaultPlan}
              onChange={(e) =>
                onChange((p) => ({
                  ...p,
                  defaultPlan: e.target.value as UserPlan,
                }))
              }
              className="w-full px-3.5 py-2.5 text-sm bg-slate-50 border border-slate-200 rounded-xl focus:bg-white focus:outline-none focus:border-blue-600"
            >
              <option value="starter">Starter (مجانية)</option>
              <option value="growth">Growth (990 ج.م)</option>
              <option value="enterprise">Enterprise (2,990 ج.م)</option>
            </select>
          </div>
        </div>

        <div className="space-y-3 pt-2 border-t border-slate-100">
          <label className="flex items-start justify-between gap-4 p-3.5 rounded-xl bg-slate-50 border border-slate-200 cursor-pointer">
            <div>
              <div className="text-xs font-bold text-slate-900">السماح بتسجيل حسابات جديدة</div>
              <div className="text-[11px] text-slate-500 mt-0.5">
                عند الإيقاف، سيتمكن المسجّلون سابقاً فقط من الدخول.
              </div>
            </div>
            <input
              type="checkbox"
              checked={configDraft.allowRegistrations}
              onChange={(e) => onChange((p) => ({ ...p, allowRegistrations: e.target.checked }))}
              className="mt-1 w-4 h-4 accent-blue-700"
            />
          </label>

          <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-3">
            <label className="flex items-start justify-between gap-4 cursor-pointer">
              <div>
                <div className="text-xs font-bold text-slate-900">
                  شريط تنبيه علوي في الصفحة الرئيسية
                </div>
                <div className="text-[11px] text-slate-500 mt-0.5">
                  مفيد لعرض عرض خصم أو رسالة ترحيب أو إشعار صيانة.
                </div>
              </div>
              <input
                type="checkbox"
                checked={configDraft.announcementEnabled}
                onChange={(e) =>
                  onChange((p) => ({
                    ...p,
                    announcementEnabled: e.target.checked,
                  }))
                }
                className="mt-1 w-4 h-4 accent-blue-700"
              />
            </label>
            {configDraft.announcementEnabled && (
              <input
                type="text"
                value={configDraft.announcementText}
                onChange={(e) => onChange((p) => ({ ...p, announcementText: e.target.value }))}
                placeholder="مثال: خصم 20% على الاشتراك السنوي لفترة محدودة"
                maxLength={300}
                className="w-full px-3.5 py-2 text-xs bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-blue-600"
              />
            )}
          </div>
        </div>

        <div className="pt-2">
          <button
            type="submit"
            disabled={savingConfig}
            className="px-5 py-2.5 bg-slate-900 hover:bg-slate-800 text-white rounded-xl text-xs font-bold inline-flex items-center gap-2 transition-colors disabled:opacity-60 cursor-pointer"
          >
            {savingConfig ? <Loader2 size={14} className="animate-spin" /> : <Save size={14} />}
            <span>حفظ إعدادات المنصة</span>
          </button>
        </div>
      </form>

      <div className="lg:col-span-4 bg-white border border-slate-200 rounded-2xl p-5 space-y-3 text-xs text-slate-600 leading-relaxed">
        <h3 className="text-sm font-extrabold text-slate-900">تفعيل الدخول بالبريد وكلمة المرور</h3>
        <p>
          واجهة الدخول بالبريد الإلكتروني وكلمة المرور جاهزة بالكامل في التطبيق. إذا ظهر تنبيه عند
          تجربتها لأول مرة، فعّل المزود من لوحة Firebase:
        </p>
        <ol className="list-decimal list-inside space-y-1 text-[11px] text-slate-700">
          <li>
            افتح مشروع <span className="font-mono-code font-bold">{FIREBASE_PROJECT_ID}</span> في
            Firebase Console.
          </li>
          <li>
            انتقل إلى <span className="font-mono-code">Authentication → Sign-in method</span>.
          </li>
          <li>
            اضغط <span className="font-mono-code">Email/Password</span> ثم فعّله واحفظ التغييرات.
          </li>
        </ol>
      </div>
    </div>
  );
};
