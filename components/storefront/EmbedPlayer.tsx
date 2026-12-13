import React, { useEffect, useState } from 'react';
import { Loader2, Store } from 'lucide-react';
import type { DisplayMode, Shop } from '../../types';
import { subscribePublicStore } from '../../services/storeService';
import { CustomerView } from './CustomerView';

interface EmbedPlayerProps {
  storeId: string;
}

const parseLayoutParam = (): DisplayMode | undefined => {
  if (typeof window === 'undefined') return undefined;
  const val = new URLSearchParams(window.location.search).get('layout');
  if (val === 'masonry' || val === 'grid' || val === 'slider' || val === 'spotlight') return val;
  return undefined;
};

export const EmbedPlayer: React.FC<EmbedPlayerProps> = ({ storeId }) => {
  const [shop, setShop] = useState<Shop | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const layoutOverride = parseLayoutParam();

  useEffect(() => {
    setLoading(true);
    const unsub = subscribePublicStore(
      storeId,
      (updated) => {
        setShop(updated);
        setLoading(false);
      },
      (err) => {
        console.error('Embed listener error:', err);
        setError('تعذر الاتصال بالمتجر المنشور حالياً.');
        setLoading(false);
      }
    );
    return () => unsub();
  }, [storeId]);

  if (loading) {
    return (
      <div className="h-screen w-screen flex items-center justify-center bg-slate-950 text-white gap-3 text-sm">
        <Loader2 className="animate-spin" size={20} />
        <span>جاري مزامنة المتجر التفاعلي...</span>
      </div>
    );
  }

  if (error || !shop) {
    return (
      <div className="h-screen w-screen flex flex-col items-center justify-center bg-slate-50 text-slate-900 p-6 text-center gap-3">
        <div className="w-12 h-12 rounded-xl bg-slate-200 flex items-center justify-center text-slate-600">
          <Store size={22} />
        </div>
        <h2 className="text-lg font-bold">هذا المتجر غير منشور حالياً</h2>
        <p className="text-sm text-slate-600 max-w-sm">
          {error || 'تأكد من تفعيل حالة النشر العام للمتجر داخل لوحة التحكم ليظهر للزوار على موقعك.'}
        </p>
      </div>
    );
  }

  return <CustomerView shop={shop} onExit={() => {}} embedded layoutOverride={layoutOverride} />;
};
