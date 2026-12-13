import React, { useCallback, useEffect, useRef, useState } from 'react';
import type { CurrencyCode, Product, StoreSection } from '../../types';
import { ImageOff, MoveHorizontal } from 'lucide-react';
import { ProductNode } from './ProductNode';
import { CLICK_SUPPRESS_MS, DRAG_THRESHOLD_PX, clamp, type Dimensions } from './viewerUtils';

interface LookbookTileProps {
  section: StoreSection;
  isMasonry: boolean;
  isSliderCard?: boolean;
  isMobileViewport: boolean;
  imageFailed: boolean;
  onImageError: () => void;
  currency: CurrencyCode;
  accentColor: string;
  openProductId: string | null;
  isTouchRevealed: boolean;
  onToggleTouchReveal: () => void;
  onToggleProduct: (productId: string) => void;
  onAddToCart: (p: Product) => void;
  compact: boolean;
}

export const LookbookTile: React.FC<LookbookTileProps> = ({
  section,
  isMasonry,
  isSliderCard = false,
  isMobileViewport,
  imageFailed,
  onImageError,
  currency,
  accentColor,
  openProductId,
  isTouchRevealed,
  onToggleTouchReveal,
  onToggleProduct,
  onAddToCart,
  compact,
}) => {
  const scrollerRef = useRef<HTMLDivElement>(null);
  const thumbRef = useRef<HTMLDivElement>(null);
  const imgRef = useRef<HTMLImageElement>(null);
  const [naturalSize, setNaturalSize] = useState<Dimensions | null>(null);
  const [isMouseHovered, setIsMouseHovered] = useState(false);
  const [canScrollX, setCanScrollX] = useState(false);
  const [hasScrolledOnce, setHasScrolledOnce] = useState(false);

  const dragRef = useRef({
    active: false,
    isMouse: false,
    startX: 0,
    startY: 0,
    startScrollLeft: 0,
    moved: false,
    lastSuppressAt: 0,
  });

  useEffect(() => {
    const img = imgRef.current;
    if (img && img.complete && img.naturalWidth > 0 && img.naturalHeight > 0) {
      setNaturalSize({ w: img.naturalWidth, h: img.naturalHeight });
    }
  }, [section.image]);

  const naturalAspect =
    naturalSize && naturalSize.h > 0 ? naturalSize.w / naturalSize.h : 1;

  // Enable panoramic horizontal swipe inside tile on mobile for wide multi-product scenes, or in uniform 4:5 grid when image is wider
  const isHorizontalFrame =
    Boolean(naturalSize) &&
    !imageFailed &&
    ((!isMasonry && naturalAspect > 0.86) ||
      (isMasonry && isMobileViewport && !compact && naturalAspect > 1.12 && section.products.length >= 2));

  const syncScrollThumb = useCallback(() => {
    const el = scrollerRef.current;
    if (!el) return;
    const maxScroll = el.scrollWidth - el.clientWidth;
    const overflow = maxScroll > 8;
    setCanScrollX(overflow);
    if (thumbRef.current && overflow) {
      const thumbRatio = clamp(el.clientWidth / el.scrollWidth, 0.16, 1);
      const progress = clamp(el.scrollLeft / maxScroll, 0, 1);
      thumbRef.current.style.width = `${thumbRatio * 100}%`;
      thumbRef.current.style.transform = `translate3d(${progress * ((1 - thumbRatio) / thumbRatio) * 100}%, 0, 0)`;
    }
  }, []);

  useEffect(() => {
    const el = scrollerRef.current;
    if (!el || !isHorizontalFrame) {
      setCanScrollX(false);
      return;
    }
    const init = () => {
      const maxScroll = el.scrollWidth - el.clientWidth;
      if (maxScroll > 8) {
        // Start aligned to right edge for Arabic RTL natural swipe exploration
        el.scrollLeft = maxScroll;
      }
      syncScrollThumb();
    };
    const raf = requestAnimationFrame(init);
    const ro = new ResizeObserver(syncScrollThumb);
    ro.observe(el);
    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
    };
  }, [isHorizontalFrame, naturalAspect, syncScrollThumb]);

  const hasOpenInTile = section.products.some((p) => p.id === openProductId);
  const pinsVisible = isMouseHovered || isTouchRevealed || hasOpenInTile;

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    const el = scrollerRef.current;
    dragRef.current = {
      active: true,
      isMouse: e.pointerType === 'mouse' && e.button === 0,
      startX: e.clientX,
      startY: e.clientY,
      startScrollLeft: el ? el.scrollLeft : 0,
      moved: false,
      lastSuppressAt: dragRef.current.lastSuppressAt,
    };
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const d = dragRef.current;
    if (!d.active) return;
    const dx = e.clientX - d.startX;
    const dy = e.clientY - d.startY;
    if (!d.moved && Math.hypot(dx, dy) > DRAG_THRESHOLD_PX) {
      d.moved = true;
    }
    if (d.moved && d.isMouse && isHorizontalFrame && scrollerRef.current) {
      scrollerRef.current.scrollLeft = d.startScrollLeft - dx;
    }
  };

  const handlePointerEnd = () => {
    const d = dragRef.current;
    if (d.moved) {
      d.lastSuppressAt = performance.now();
    }
    d.active = false;
    d.moved = false;
  };

  const handleClickCapture = (e: React.MouseEvent<HTMLDivElement>) => {
    const d = dragRef.current;
    if (d.moved || performance.now() - d.lastSuppressAt < CLICK_SUPPRESS_MS) {
      e.stopPropagation();
      e.preventDefault();
    }
  };

  return (
    <div
      onPointerEnter={(e) => {
        if (e.pointerType === 'mouse') setIsMouseHovered(true);
      }}
      onPointerLeave={(e) => {
        if (e.pointerType === 'mouse') setIsMouseHovered(false);
        handlePointerEnd();
      }}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerEnd}
      onPointerCancel={handlePointerEnd}
      onClickCapture={handleClickCapture}
      onClick={(e) => {
        e.stopPropagation();
        if ((e.target as HTMLElement).closest('[data-hotspot="true"]')) return;
        if (!isMouseHovered) {
          onToggleTouchReveal();
        }
      }}
      className={`${
        isSliderCard
          ? 'w-[82vw] sm:w-[340px] lg:w-[375px] shrink-0 snap-start aspect-[4/5]'
          : isMasonry
            ? 'break-inside-avoid mb-5'
            : 'aspect-[4/5]'
      } relative bg-surface overflow-hidden rounded-2xl border border-line hover:border-ink/40 transition-colors duration-200`}
    >
      {imageFailed || !section.image ? (
        <div className="w-full min-h-[260px] h-full flex flex-col items-center justify-center bg-slate-100 text-slate-500 gap-2 p-6">
          <ImageOff size={28} />
          <span className="text-xs font-bold">{section.name}</span>
        </div>
      ) : (
        <div
          ref={scrollerRef}
          dir="ltr"
          onScroll={() => {
            syncScrollThumb();
            if (!hasScrolledOnce) setHasScrolledOnce(true);
          }}
          className={
            isHorizontalFrame
              ? `${
                  isMasonry ? 'h-[64vh] min-h-[360px] max-h-[520px]' : 'h-full'
                } w-full overflow-x-auto overflow-y-hidden [scrollbar-width:none] [&::-webkit-scrollbar]:hidden touch-pan-xy select-none cursor-grab active:cursor-grabbing`
              : 'relative w-full h-full'
          }
        >
          <div
            className="relative"
            style={
              isHorizontalFrame
                ? {
                    height: '100%',
                    aspectRatio: `${naturalSize!.w} / ${naturalSize!.h}`,
                  }
                : {
                    width: '100%',
                  }
            }
          >
            <img
              ref={imgRef}
              src={section.image}
              alt={section.name}
              draggable={false}
              decoding="async"
              loading="lazy"
              referrerPolicy="no-referrer"
              onLoad={(e) => {
                const img = e.currentTarget;
                if (img.naturalWidth > 0 && img.naturalHeight > 0) {
                  setNaturalSize({ w: img.naturalWidth, h: img.naturalHeight });
                }
              }}
              onError={onImageError}
              className={
                isHorizontalFrame
                  ? 'w-full h-full object-fill block select-none pointer-events-none'
                  : 'w-full h-auto block select-none pointer-events-none'
              }
            />

            {/* Exact-coordinate hotspot layer locked directly to the rendered image box */}
            <div
              className={`absolute inset-0 transition-opacity duration-200 ${
                pinsVisible ? 'opacity-100' : 'opacity-0 pointer-events-none'
              }`}
            >
              {section.products.map((product) => (
                <ProductNode
                  key={product.id}
                  product={product}
                  currency={currency}
                  accentColor={accentColor}
                  variant="lookbook"
                  compact={compact}
                  hideInlineCard={isMobileViewport}
                  interactive={pinsVisible}
                  isOpen={openProductId === product.id}
                  onToggle={() => onToggleProduct(product.id)}
                  onAddToCart={onAddToCart}
                />
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Subtle swipe cue inside horizontally pannable mobile tiles */}
      {canScrollX && !hasScrolledOnce && !pinsVisible && (
        <div
          dir="rtl"
          className="pointer-events-none absolute top-3 left-1/2 -translate-x-1/2 flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-slate-950/70 backdrop-blur-sm text-white text-[11px] font-semibold whitespace-nowrap"
        >
          <MoveHorizontal size={13} />
          <span>اسحب يميناً ويساراً</span>
        </div>
      )}

      {/* Compact scroll position bar */}
      {canScrollX && (
        <div
          dir="ltr"
          aria-hidden="true"
          className="pointer-events-none absolute bottom-2.5 left-1/2 -translate-x-1/2 w-24 h-1 rounded-full bg-black/35 overflow-hidden backdrop-blur-sm"
        >
          <div ref={thumbRef} className="h-full rounded-full bg-white will-change-transform" />
        </div>
      )}

      {/* Subtle Scene Title Caption on Desktop Hover */}
      <div
        className={`pointer-events-none absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/70 via-black/25 to-transparent p-3.5 transition-opacity duration-200 flex items-center justify-between text-white text-xs ${
          isMouseHovered ? 'opacity-100' : 'opacity-0'
        }`}
      >
        <span className="font-bold truncate text-sm">{section.name}</span>
        <span className="tabular-nums text-white/90 text-[11px] font-semibold shrink-0">
          {section.products.length} قطع
        </span>
      </div>
    </div>
  );
};
