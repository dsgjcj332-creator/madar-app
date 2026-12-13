import React, { useState } from 'react';
import { ArrowUpLeft, ChevronDown, Mail, MessageCircle, ShieldCheck } from 'lucide-react';
import type { User } from 'firebase/auth';
import type { PlatformConfig } from '../../types';
import type { AuthMode } from '../auth/AuthModal';
import { BrandMark } from '../common/BrandMark';
import { EthicalPolicyModal } from '../common/EthicalPolicyModal';

interface LandingFooterProps {
  brandName: string;
  user: User | null;
  platformConfig: PlatformConfig;
  whatsappDigits: string;
  faqs: Array<{ q: string; a: string }>;
  onCtaAction: (mode?: AuthMode) => void;
}

export const LandingFooter: React.FC<LandingFooterProps> = ({
  brandName,
  user,
  platformConfig,
  whatsappDigits,
  faqs,
  onCtaAction,
}) => {
  const [openFaqIdx, setOpenFaqIdx] = useState<number | null>(0);
  const [policyModalOpen, setPolicyModalOpen] = useState(false);

  return (
    <>
      {/* FAQ Section */}
      <section id="faq" className="bg-white border-t border-line py-20 lg:py-24">
        <div className="max-w-3xl mx-auto px-6 space-y-10">
          <div className="text-center space-y-2">
            <p className="text-xs font-medium text-ink-subtle">توضيحات سريعة</p>
            <h2 className="text-2xl lg:text-3xl font-bold text-ink tracking-tight">
              الأسئلة الشائعة
            </h2>
            <p className="text-sm text-ink-muted">
              إجابات مباشرة حول الربط، التحديث التلقائي، وتجربة التصفح على الموبايل.
            </p>
          </div>

          <div className="divide-y divide-line border-y border-line">
            {faqs.map((item, idx) => {
              const isOpen = openFaqIdx === idx;
              return (
                <div key={item.q}>
                  <button
                    type="button"
                    aria-expanded={isOpen}
                    onClick={() => setOpenFaqIdx(isOpen ? null : idx)}
                    className="w-full py-5 flex items-center justify-between gap-4 text-right hover:text-ink-soft transition-colors cursor-pointer"
                  >
                    <span className="text-sm sm:text-base font-bold text-ink">{item.q}</span>
                    <ChevronDown
                      size={18}
                      className={`shrink-0 transition-transform duration-200 ${
                        isOpen ? 'rotate-180 text-ink' : 'text-ink-subtle'
                      }`}
                    />
                  </button>
                  {isOpen && (
                    <div className="pb-5 text-sm text-ink-muted leading-relaxed">{item.a}</div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {/* Final CTA — Clean White Gallery Frame */}
      <section className="bg-white max-w-7xl mx-auto px-6 py-16 lg:py-20">
        <div className="bg-surface text-ink rounded-3xl p-8 sm:p-14 border border-line flex flex-col lg:flex-row items-start lg:items-center justify-between gap-8">
          <div className="space-y-3 max-w-xl">
            <p className="text-xs font-medium text-ink-subtle">جاهز للإطلاق في دقائق</p>
            <h2
              className="text-2xl sm:text-3xl font-bold leading-tight tracking-tight"
              style={{ textWrap: 'balance' }}
            >
              حوّل صور متجرك إلى تجربة بيع تفاعلية متكاملة
            </h2>
            <p className="text-sm text-ink-muted leading-relaxed">
              ارفع أول صورة الآن، حدّد نقاط المنتجات بألوانها ومقاساتها وأسعارها، وانسخ سطر التضمين في موقعك دون تغيير قالبك.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-3 shrink-0">
            <button
              type="button"
              onClick={() => onCtaAction('register')}
              className="px-7 py-3.5 bg-ink hover:bg-ink-soft text-white rounded-xl text-sm font-semibold inline-flex items-center gap-2 transition-colors duration-150 cursor-pointer whitespace-nowrap"
            >
              <span>{user ? 'افتح لوحة متجري' : 'ابدأ مجاناً الآن'}</span>
              <ArrowUpLeft size={16} />
            </button>
            <a
              href="#demo"
              className="px-6 py-3.5 bg-white border border-line-strong hover:border-ink text-ink rounded-xl text-sm font-medium transition-colors duration-150 whitespace-nowrap"
            >
              جرّب العرض أولاً
            </a>
          </div>
        </div>
      </section>

      {/* Quiet Editorial Footer */}
      <footer className="bg-white border-t border-line py-12">
        <div className="max-w-7xl mx-auto px-6 space-y-8">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-8 text-xs text-ink-muted">
            <div className="space-y-3">
              <div className="inline-flex items-center gap-2.5">
                <BrandMark size={28} variant="dark" />
                <span className="text-base font-bold text-ink font-display">{brandName}</span>
              </div>
              <p className="leading-relaxed max-w-xs">
                منصة عربية لتحويل صور المنتجات والباقات إلى واجهات شراء تفاعلية قابلة للتضمين في أي متجر إلكتروني.
              </p>
            </div>

            <div className="flex flex-col gap-2.5">
              <span className="font-bold text-ink text-xs">روابط سريعة</span>
              <a href="#demo" className="hover:text-ink transition-colors w-fit">
                العرض التفاعلي
              </a>
              <a href="#how" className="hover:text-ink transition-colors w-fit">
                كيف يعمل
              </a>
              <a href="#integrations" className="hover:text-ink transition-colors w-fit">
                الربط والتضمين
              </a>
              <a href="#pricing" className="hover:text-ink transition-colors w-fit">
                الباقات والأسعار
              </a>
              <button
                type="button"
                onClick={() => setPolicyModalOpen(true)}
                className="inline-flex items-center gap-1.5 font-semibold text-ink hover:text-ink-muted transition-colors w-fit cursor-pointer"
              >
                <ShieldCheck size={13} />
                <span>ميثاق المحتوى الملتزم</span>
              </button>
            </div>

            <div className="flex flex-col gap-2.5">
              <span className="font-bold text-ink text-xs">الدعم والتواصل</span>
              {platformConfig.supportEmail && (
                <a
                  href={`mailto:${platformConfig.supportEmail}`}
                  className="inline-flex items-center gap-2 hover:text-ink transition-colors w-fit"
                >
                  <Mail size={14} className="text-ink-subtle" />
                  <span>{platformConfig.supportEmail}</span>
                </a>
              )}
              {whatsappDigits && (
                <a
                  href={`https://wa.me/${whatsappDigits}`}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-2 hover:text-ink transition-colors w-fit"
                >
                  <MessageCircle size={14} className="text-ink-subtle" />
                  <span>واتساب الدعم الفني</span>
                </a>
              )}
              <div className="pt-1 text-ink-subtle">العربية · RTL · الجنيه المصري</div>
            </div>
          </div>

          <div className="pt-6 border-t border-line flex flex-col sm:flex-row items-center justify-between gap-2 text-[11px] text-ink-subtle">
            <span>© {new Date().getFullYear()} {brandName}. جميع الحقوق محفوظة.</span>
            <span>مصمّم للمتاجر الإلكترونية الملتزمة والباقات التفاعلية</span>
          </div>
        </div>
      </footer>

      <EthicalPolicyModal
        open={policyModalOpen}
        platformName={brandName}
        onClose={() => setPolicyModalOpen(false)}
      />
    </>
  );
};
