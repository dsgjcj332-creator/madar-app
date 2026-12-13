import React, { useEffect } from 'react';
import { Ban, CheckCircle2, ShieldCheck, X } from 'lucide-react';
import {
  ALLOWED_COMMERCE_SECTORS,
  ETHICAL_POLICY_SUMMARY,
  PROHIBITED_CONTENT_RULES,
} from '../../data/ethicalPolicy';

interface EthicalPolicyModalProps {
  open: boolean;
  platformName?: string;
  onClose: () => void;
}

export const EthicalPolicyModal: React.FC<EthicalPolicyModalProps> = ({
  open,
  platformName = 'مدار',
  onClose,
}) => {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      dir="rtl"
      className="fixed inset-0 z-[120] bg-ink/55 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="ethical-charter-title"
        className="w-full max-w-2xl bg-white border border-line rounded-2xl shadow-2xl overflow-hidden my-8"
      >
        <div className="px-6 py-4 border-b border-line bg-surface flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-ink text-white flex items-center justify-center shrink-0">
              <ShieldCheck size={18} />
            </div>
            <div>
              <h3 id="ethical-charter-title" className="text-base font-bold text-ink">
                ميثاق المحتوى الملتزم وسياسة التجارة النظيفة في {platformName}
              </h3>
              <p className="text-[11px] text-ink-muted">
                ضوابط النشر التلقائي والفحص الذكي لحماية المنصة والمتاجر
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="إغلاق"
            className="p-2 text-ink-subtle hover:text-ink hover:bg-white rounded-lg transition-colors cursor-pointer"
          >
            <X size={18} />
          </button>
        </div>

        <div className="p-6 space-y-5 max-h-[75vh] overflow-y-auto">
          <p className="text-xs text-ink-soft leading-relaxed bg-surface border border-line rounded-xl p-4">
            {ETHICAL_POLICY_SUMMARY}
          </p>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="border border-line rounded-xl p-4 space-y-3 bg-white">
              <div className="flex items-center gap-2 text-xs font-bold text-ink">
                <CheckCircle2 size={16} className="text-emerald-700 shrink-0" />
                <span>القطاعات المسموحة والمدعومة</span>
              </div>
              <ul className="space-y-2.5">
                {ALLOWED_COMMERCE_SECTORS.map((rule) => (
                  <li key={rule.title} className="text-xs space-y-0.5">
                    <div className="font-bold text-ink">{rule.title}</div>
                    <div className="text-[11px] text-ink-muted leading-relaxed">
                      {rule.description}
                    </div>
                  </li>
                ))}
              </ul>
            </div>

            <div className="border border-red-200 rounded-xl p-4 space-y-3 bg-red-50/40">
              <div className="flex items-center gap-2 text-xs font-bold text-red-900">
                <Ban size={16} className="text-red-700 shrink-0" />
                <span>المحتوى والسلع المحظورة</span>
              </div>
              <ul className="space-y-2.5">
                {PROHIBITED_CONTENT_RULES.map((rule) => (
                  <li key={rule.title} className="text-xs space-y-0.5">
                    <div className="font-bold text-red-950">{rule.title}</div>
                    <div className="text-[11px] text-red-800/90 leading-relaxed">
                      {rule.description}
                    </div>
                  </li>
                ))}
              </ul>
            </div>
          </div>

          <div className="text-[11px] text-ink-muted leading-relaxed border-t border-line pt-4">
            ملاحظة: يتم فحص كل صورة تُرفع للمنصة آلياً عبر الذكاء الاصطناعي قبل حفظها، وتُرفض أي صورة مخالفة مع توضيح السبب مباشرة دون تخزينها.
          </div>
        </div>

        <div className="px-6 py-3.5 border-t border-line bg-surface flex justify-end">
          <button
            type="button"
            onClick={onClose}
            className="px-5 py-2 bg-ink hover:bg-ink-soft text-white rounded-xl text-xs font-bold cursor-pointer"
          >
            فهمت وأوافق
          </button>
        </div>
      </div>
    </div>
  );
};
