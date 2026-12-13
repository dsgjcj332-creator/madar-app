import React from 'react';
import { Check } from 'lucide-react';
import type { AuthMode } from '../auth/AuthModal';

interface PricingSectionProps {
  billingCycle: 'monthly' | 'yearly';
  onBillingCycleChange: (cycle: 'monthly' | 'yearly') => void;
  onCtaAction: (mode?: AuthMode) => void;
}

export const PricingSection: React.FC<PricingSectionProps> = ({
  billingCycle,
  onBillingCycleChange,
  onCtaAction,
}) => {
  return (
    <section id="pricing" className="bg-white max-w-7xl mx-auto px-6 py-20 lg:py-24 space-y-12">
      <div className="text-center max-w-2xl mx-auto space-y-4">
        <p className="text-xs font-medium text-ink-subtle">خطط مرنة بدون عمولة على المبيعات</p>
        <h2
          className="text-2xl lg:text-3xl font-bold text-ink tracking-tight"
          style={{ textWrap: 'balance' }}
        >
          باقات واضحة بالجنيه المصري
        </h2>
        <p className="text-sm text-ink-muted leading-relaxed">
          ابدأ بتجربة متجرك الأول مجاناً، وترقّ في أي وقت عند زيادة عدد المشاهد أو تفعيل المزامنة التلقائية.
        </p>

        <div className="inline-flex items-center gap-1 p-1 bg-surface border border-line rounded-xl text-xs font-semibold">
          <button
            type="button"
            onClick={() => onBillingCycleChange('monthly')}
            className={`px-4 py-2 rounded-lg transition-colors duration-150 cursor-pointer whitespace-nowrap ${
              billingCycle === 'monthly'
                ? 'bg-white text-ink border border-line shadow-xs'
                : 'text-ink-muted hover:text-ink'
            }`}
          >
            دفع شهري
          </button>
          <button
            type="button"
            onClick={() => onBillingCycleChange('yearly')}
            className={`px-4 py-2 rounded-lg transition-colors duration-150 cursor-pointer whitespace-nowrap ${
              billingCycle === 'yearly'
                ? 'bg-white text-ink border border-line shadow-xs'
                : 'text-ink-muted hover:text-ink'
            }`}
          >
            دفع سنوي · وفر 20%
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-6 items-stretch">
        {/* Starter */}
        <div className="bg-white border border-line rounded-2xl p-8 flex flex-col justify-between space-y-7">
          <div className="space-y-4">
            <div className="text-xs font-semibold text-ink-muted">Starter · للتجربة والانطلاق</div>
            <div className="text-4xl font-bold text-ink tabular-nums font-display">
              0 <span className="text-sm font-normal text-ink-muted">ج.م / شهرياً</span>
            </div>
            <p className="text-xs text-ink-muted leading-relaxed">
              مناسبة لتجربة الربط على موقعك قبل الاشتراك
            </p>
            <ul className="space-y-3 text-sm text-ink-soft pt-5 border-t border-line">
              <li className="flex items-center gap-2.5">
                <Check size={15} className="text-ink shrink-0" />
                <span>متجر واحد و3 مشاهد تفاعلية</span>
              </li>
              <li className="flex items-center gap-2.5">
                <Check size={15} className="text-ink shrink-0" />
                <span>حتى 40 نقطة منتج لكل مشهد</span>
              </li>
              <li className="flex items-center gap-2.5">
                <Check size={15} className="text-ink shrink-0" />
                <span>سحب بانورامي وتكبير على الموبايل</span>
              </li>
              <li className="flex items-center gap-2.5">
                <Check size={15} className="text-ink shrink-0" />
                <span>كود التضمين الموحد + Iframe</span>
              </li>
            </ul>
          </div>
          <button
            type="button"
            onClick={() => onCtaAction('register')}
            className="w-full py-3 px-4 border border-line-strong hover:border-ink hover:bg-surface rounded-xl text-xs font-semibold text-ink transition-colors duration-150 cursor-pointer"
          >
            ابدأ مجاناً
          </button>
        </div>

        {/* Featured Growth — Pure White with Onyx Architectural Frame */}
        <div className="bg-white text-ink border-[1.5px] border-ink rounded-2xl p-8 flex flex-col justify-between space-y-7">
          <div className="space-y-4">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-bold text-ink">Growth · للمتاجر النامية</span>
              <span className="text-xs font-semibold text-gold-600">الأكثر اختياراً</span>
            </div>
            <div className="text-4xl font-bold text-ink tabular-nums font-display">
              {billingCycle === 'monthly' ? '990' : '790'}{' '}
              <span className="text-sm font-normal text-ink-muted">ج.م / شهرياً</span>
            </div>
            <p className="text-xs text-ink-muted tabular-nums leading-relaxed">
              {billingCycle === 'yearly'
                ? 'تُدفع سنوياً (9,480 ج.م)'
                : 'إلغاء أو تعديل في أي وقت'}
            </p>
            <ul className="space-y-3 text-sm text-ink pt-5 border-t border-line">
              <li className="flex items-center gap-2.5">
                <Check size={15} className="text-ink shrink-0" />
                <span>5 متاجر و30 مشهداً تفاعلياً</span>
              </li>
              <li className="flex items-center gap-2.5">
                <Check size={15} className="text-ink shrink-0" />
                <span>تحليل الصور بالذكاء الاصطناعي</span>
              </li>
              <li className="flex items-center gap-2.5">
                <Check size={15} className="text-ink shrink-0" />
                <span>مزامنة كتالوج Shopify / سلة / زد / خاص</span>
              </li>
              <li className="flex items-center gap-2.5">
                <Check size={15} className="text-ink shrink-0" />
                <span>Webhooks فورية بتوقيع HMAC-SHA256</span>
              </li>
            </ul>
          </div>
          <button
            type="button"
            onClick={() => onCtaAction('register')}
            className="w-full py-3 px-4 bg-ink hover:bg-ink-soft rounded-xl text-xs font-semibold text-white transition-colors duration-150 cursor-pointer"
          >
            ابدأ بباقة النمو
          </button>
        </div>

        {/* Enterprise */}
        <div className="bg-white border border-line rounded-2xl p-8 flex flex-col justify-between space-y-7">
          <div className="space-y-4">
            <div className="text-xs font-semibold text-ink-muted">
              Enterprise · للمعارض والشركات
            </div>
            <div className="text-4xl font-bold text-ink tabular-nums font-display">
              {billingCycle === 'monthly' ? '2,990' : '2,390'}{' '}
              <span className="text-sm font-normal text-ink-muted">ج.م / شهرياً</span>
            </div>
            <p className="text-xs text-ink-muted tabular-nums leading-relaxed">
              {billingCycle === 'yearly'
                ? 'تُدفع سنوياً (28,680 ج.م)'
                : 'دعم مخصص للربط مع أنظمتك'}
            </p>
            <ul className="space-y-3 text-sm text-ink-soft pt-5 border-t border-line">
              <li className="flex items-center gap-2.5">
                <Check size={15} className="text-ink shrink-0" />
                <span>متاجر ومشاهد ونقاط غير محدودة</span>
              </li>
              <li className="flex items-center gap-2.5">
                <Check size={15} className="text-ink shrink-0" />
                <span>REST API مفتوح لموقعك وتطبيقك</span>
              </li>
              <li className="flex items-center gap-2.5">
                <Check size={15} className="text-ink shrink-0" />
                <span>دعم ربط الأنظمة الداخلية ERP والمخزون</span>
              </li>
              <li className="flex items-center gap-2.5">
                <Check size={15} className="text-ink shrink-0" />
                <span>مساعدة مباشرة في التضمين والإطلاق</span>
              </li>
            </ul>
          </div>
          <button
            type="button"
            onClick={() => onCtaAction('register')}
            className="w-full py-3 px-4 border border-line-strong hover:border-ink hover:bg-surface rounded-xl text-xs font-semibold text-ink transition-colors duration-150 cursor-pointer"
          >
            أنشئ حساب الشركات
          </button>
        </div>
      </div>
    </section>
  );
};
