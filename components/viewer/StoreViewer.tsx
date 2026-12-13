import React, { useEffect, useRef, useState } from 'react';
import type { CurrencyCode, DisplayMode, Product, StoreSection } from '../../types';
import { ChevronLeft, ChevronRight, ImageOff, Map } from 'lucide-react';
import { LookbookTile } from './LookbookTile';
import { MobileProductSheet } from './MobileProductSheet';
import { SpotlightStage } from './SpotlightStage';

interface StoreViewerProps {
  sections: StoreSection[];
  currency?: CurrencyCode;
  accentColor?: string;
  displayMode?: DisplayMode;
  onAddToCart: (product: Product) => void;
  onPinClick?: (product: Product, section: StoreSection) => void;
  onAddSceneRequest?: () => void;
  compact?: boolean;
}

export const StoreViewer: React.FC<StoreViewerProps> = ({
  sections,
  currency = 'EGP',
  accentColor = '#111111',
  displayMode = 'spotlight',
  onAddToCart,
  onPinClick,
  onAddSceneRequest,
  compact = false,
}) => {
  const [activeSectionIndex, setActiveSectionIndex] = useState(0);
  const [openProductId, setOpenProductId] = useState<string | null>(null);
  const [revealedTileId, setRevealedTileId] = useState<string | null>(null);
  const [failedImages, setFailedImages] = useState<Record<string, boolean>>({});
  const sliderTrackRef = useRef<HTMLDivElement>(null);
  const [isMobileViewport, setIsMobileViewport] = useState<boolean>(() =>
    typeof window !== 'undefined' ? window.innerWidth < 640 : false
  );

  useEffect(() => {
    const mq = window.matchMedia('(max-width: 639px)');
    const sync = () => setIsMobileViewport(mq.matches);
    sync();
    mq.addEventListener('change', sync);
    return () => mq.removeEventListener('change', sync);
  }, []);

  const safeIndex = activeSectionIndex >= sections.length ? 0 : activeSectionIndex;
  const activeSection = sections[safeIndex];

  // Preload adjacent virtual tour scenes in background for instant mobile scene switching
  useEffect(() => {
    if (!sections || sections.length <= 1) return;
    const targets = [
      sections[(safeIndex + 1) % sections.length]?.image,
      sections[(safeIndex - 1 + sections.length) % sections.length]?.image,
    ].filter((src): src is string => Boolean(src));
    for (const src of targets) {
      const preloadImg = new Image();
      preloadImg.decoding = 'async';
      preloadImg.src = src;
    }
  }, [safeIndex, sections]);

  const allProducts = sections.flatMap((s) => s.products);
  const openProduct = openProductId ? allProducts.find((p) => p.id === openProductId) || null : null;

  const handleNextSection = () => {
    setActiveSectionIndex((prev) => (prev + 1) % sections.length);
    setOpenProductId(null);
  };

  const handlePrevSection = () => {
    setActiveSectionIndex((prev) => (prev - 1 + sections.length) % sections.length);
    setOpenProductId(null);
  };

  if (!sections || sections.length === 0) {
    return (
      <div className="w-full h-full min-h-[360px] flex flex-col items-center justify-center bg-slate-900 text-slate-200 p-8 text-center gap-4">
        <ImageOff size={36} className="text-slate-400" />
        <div className="space-y-1">
          <p className="text-base font-bold">لا توجد مشاهد مضافة في هذا المتجر بعد</p>
          <p className="text-xs text-slate-400 max-w-md">
            أضف صورة واحدة على الأقل في محرر المشاهد وسيتولى الذكاء الاصطناعي استخراج نقاط الشراء التفاعلية تلقائياً.
          </p>
        </div>
        {onAddSceneRequest && (
          <button
            type="button"
            onClick={onAddSceneRequest}
            className="px-5 py-2.5 bg-slate-800 hover:bg-slate-700 border border-white/15 text-white rounded-lg text-xs font-bold transition-colors shadow-lg cursor-pointer"
          >
            إضافة أول صورة بالذكاء الاصطناعي
          </button>
        )}
      </div>
    );
  }

  // Masonry Lookbook, Uniform Grid & Horizontal Slider Carousel Modes
  if (displayMode === 'masonry' || displayMode === 'grid' || displayMode === 'slider') {
    const isMasonry = displayMode === 'masonry';
    const isSlider = displayMode === 'slider';

    const scrollSliderBy = (dir: 1 | -1) => {
      const track = sliderTrackRef.current;
      if (!track) return;
      const step = Math.max(280, Math.round(track.clientWidth * 0.72));
      track.scrollBy({ left: dir * step, behavior: 'smooth' });
    };

    const handleProductToggle = (pid: string, section: StoreSection) => {
      setRevealedTileId(section.id);
      setOpenProductId((prev) => {
        const next = prev === pid ? null : pid;
        if (next && onPinClick) {
          const prod = section.products.find((p) => p.id === pid);
          if (prod) onPinClick(prod, section);
        }
        return next;
      });
    };

    return (
      <div
        className="w-full min-h-full bg-white text-ink p-3 sm:p-6 lg:p-8"
        onClick={() => setOpenProductId(null)}
      >
        <div className="max-w-7xl mx-auto relative">
          {isSlider && sections.length > 1 && (
            <div className="flex items-center justify-between gap-3 mb-4">
              <p className="text-xs text-ink-muted">
                اسحب أفقياً أو استخدم الأسهم لاستكشاف المشاهد والتسوق من النقاط
              </p>
              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    scrollSliderBy(1);
                  }}
                  aria-label="السابق"
                  className="w-11 h-11 sm:w-9 sm:h-9 rounded-lg border border-line bg-white hover:border-ink text-ink flex items-center justify-center cursor-pointer transition-colors"
                >
                  <ChevronRight size={17} />
                </button>
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    scrollSliderBy(-1);
                  }}
                  aria-label="التالي"
                  className="w-11 h-11 sm:w-9 sm:h-9 rounded-lg border border-line bg-white hover:border-ink text-ink flex items-center justify-center cursor-pointer transition-colors"
                >
                  <ChevronLeft size={17} />
                </button>
              </div>
            </div>
          )}

          <div
            ref={isSlider ? sliderTrackRef : undefined}
            className={
              isSlider
                ? 'flex items-stretch gap-4 overflow-x-auto snap-x snap-mandatory pb-3 [scrollbar-width:thin]'
                : isMasonry
                  ? 'columns-1 sm:columns-2 lg:columns-3 xl:columns-4 gap-5'
                  : 'grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5'
            }
          >
            {sections.map((section) => (
              <LookbookTile
                key={section.id}
                section={section}
                isMasonry={isMasonry}
                isSliderCard={isSlider}
                isMobileViewport={isMobileViewport}
                imageFailed={Boolean(failedImages[section.id])}
                onImageError={() =>
                  setFailedImages((prev) => ({ ...prev, [section.id]: true }))
                }
                currency={currency}
                accentColor={accentColor}
                openProductId={openProductId}
                isTouchRevealed={revealedTileId === section.id}
                onToggleTouchReveal={() => {
                  setRevealedTileId((prev) => (prev === section.id ? null : section.id));
                  if (section.products.some((p) => p.id === openProductId)) {
                    setOpenProductId(null);
                  }
                }}
                onToggleProduct={(pid) => handleProductToggle(pid, section)}
                onAddToCart={onAddToCart}
                compact={compact}
              />
            ))}
          </div>
        </div>

        {isMobileViewport && openProduct && (
          <MobileProductSheet
            product={openProduct}
            currency={currency}
            accentColor={accentColor}
            onClose={() => setOpenProductId(null)}
            onAddToCart={(p) => {
              onAddToCart(p);
              setOpenProductId(null);
            }}
          />
        )}
      </div>
    );
  }

  // Spotlight Panoramic Single-Scene Mode
  return (
    <div className="relative w-full h-full bg-slate-950 overflow-hidden select-none">
      <SpotlightStage
        key={activeSection.id}
        section={activeSection}
        imageFailed={Boolean(failedImages[activeSection.id])}
        onImageError={() =>
          setFailedImages((prev) => ({ ...prev, [activeSection.id]: true }))
        }
        currency={currency}
        accentColor={accentColor}
        openProductId={openProductId}
        onToggleProduct={(pid) => {
          setOpenProductId((prev) => {
            const next = prev === pid ? null : pid;
            if (next && onPinClick) {
              const prod = activeSection.products.find((p) => p.id === pid);
              if (prod) onPinClick(prod, activeSection);
            }
            return next;
          });
        }}
        onCloseProduct={() => setOpenProductId(null)}
        onAddToCart={onAddToCart}
        hasMultipleScenes={sections.length > 1}
        isMobileViewport={isMobileViewport}
        compact={compact}
      />

      {sections.length > 1 && (
        <div className="absolute bottom-4 inset-x-0 flex items-center justify-center gap-2 z-30 pointer-events-none px-16 sm:px-4">
          <button
            type="button"
            onClick={handlePrevSection}
            aria-label="المشهد السابق"
            className="pointer-events-auto w-11 h-11 flex items-center justify-center rounded-full bg-slate-950/85 backdrop-blur-md border border-white/15 hover:bg-slate-900 text-white transition-colors shadow-lg cursor-pointer shrink-0"
          >
            <ChevronRight size={18} />
          </button>

          <div className="pointer-events-auto bg-slate-950/85 backdrop-blur-md px-3.5 min-h-[44px] rounded-xl border border-white/15 flex items-center gap-2 text-xs sm:text-sm shadow-xl min-w-0">
            <Map size={14} className="text-white/75 shrink-0 hidden sm:block" />
            <span className="text-white font-bold whitespace-nowrap max-w-[110px] sm:max-w-xs truncate">
              {activeSection.name}
            </span>
            <span className="text-[11px] text-slate-300 tabular-nums whitespace-nowrap shrink-0">
              {safeIndex + 1} / {sections.length}
            </span>
          </div>

          <button
            type="button"
            onClick={handleNextSection}
            aria-label="المشهد التالي"
            className="pointer-events-auto w-11 h-11 flex items-center justify-center rounded-full bg-slate-950/85 backdrop-blur-md border border-white/15 hover:bg-slate-900 text-white transition-colors shadow-lg cursor-pointer shrink-0"
          >
            <ChevronLeft size={18} />
          </button>
        </div>
      )}

      {isMobileViewport && openProduct && (
        <MobileProductSheet
          product={openProduct}
          currency={currency}
          accentColor={accentColor}
          onClose={() => setOpenProductId(null)}
          onAddToCart={(p) => {
            onAddToCart(p);
            setOpenProductId(null);
          }}
        />
      )}
    </div>
  );
};
