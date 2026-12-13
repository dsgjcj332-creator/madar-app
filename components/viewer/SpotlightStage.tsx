import React, { useCallback, useEffect, useRef, useState } from 'react';
import type { CurrencyCode, Product, StoreSection } from '../../types';
import {
  Compass,
  Crosshair,
  Eye,
  EyeOff,
  ImageOff,
  Minus,
  MoveHorizontal,
  Plus,
  RotateCcw,
} from 'lucide-react';
import { ProductNode } from './ProductNode';
import { useGyroscopePan } from './useGyroscopePan';
import {
  CLICK_SUPPRESS_MS,
  DOUBLE_TAP_DIST_PX,
  DOUBLE_TAP_MS,
  DRAG_THRESHOLD_PX,
  FRICTION,
  MAX_SCALE,
  MIN_SCALE,
  STOP_VELOCITY,
  clamp,
  type Dimensions,
  type TransformState,
} from './viewerUtils';

interface SpotlightStageProps {
  section: StoreSection;
  imageFailed: boolean;
  onImageError: () => void;
  currency: CurrencyCode;
  accentColor: string;
  openProductId: string | null;
  onToggleProduct: (productId: string) => void;
  onCloseProduct: () => void;
  onAddToCart: (p: Product) => void;
  hasMultipleScenes: boolean;
  isMobileViewport: boolean;
  compact: boolean;
}

export const SpotlightStage: React.FC<SpotlightStageProps> = ({
  section,
  imageFailed,
  onImageError,
  currency,
  accentColor,
  openProductId,
  onToggleProduct,
  onCloseProduct,
  onAddToCart,
  hasMultipleScenes,
  isMobileViewport,
  compact,
}) => {
  const viewportRef = useRef<HTMLDivElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const imgRef = useRef<HTMLImageElement>(null);
  const thumbRef = useRef<HTMLDivElement>(null);

  const [isCoarsePointer] = useState<boolean>(() =>
    typeof window !== 'undefined' && typeof window.matchMedia === 'function'
      ? window.matchMedia('(pointer: coarse)').matches
      : false
  );

  const [viewport, setViewport] = useState<Dimensions>({ w: 0, h: 0 });
  const [naturalSize, setNaturalSize] = useState<Dimensions | null>(null);
  const [isMouseHovered, setIsMouseHovered] = useState(false);
  const [touchPinsVisible, setTouchPinsVisible] = useState<boolean>(
    () => isCoarsePointer || isMobileViewport
  );
  const [isActivelyGesturing, setIsActivelyGesturing] = useState(false);
  const [isZoomed, setIsZoomed] = useState(false);
  const [showSwipeHint, setShowSwipeHint] = useState(true);
  const [canPanHorizontal, setCanPanHorizontal] = useState(false);

  const transformRef = useRef<TransformState>({ x: 0, y: 0, scale: 1 });
  const baseSizeRef = useRef<Dimensions>({ w: 0, h: 0 });
  const viewportSizeRef = useRef<Dimensions>({ w: 0, h: 0 });
  const initializedRef = useRef(false);

  const pointersRef = useRef<globalThis.Map<number, { x: number; y: number }>>(
    new globalThis.Map()
  );
  const gestureRef = useRef({
    startX: 0,
    startY: 0,
    startTx: 0,
    startTy: 0,
    lastX: 0,
    lastY: 0,
    lastTime: 0,
    vx: 0,
    vy: 0,
    moved: false,
    capturedPointerId: null as number | null,
    wasPinch: false,
    pinchStartDist: 0,
    pinchStartScale: 1,
    pinchAnchorImgX: 0,
    pinchAnchorImgY: 0,
    lastSuppressClickAt: 0,
    lastTapAt: 0,
    lastTapX: 0,
    lastTapY: 0,
    singleTapTimer: null as number | null,
  });
  const animFrameRef = useRef<number | null>(null);

  const stopAnimation = useCallback(() => {
    if (animFrameRef.current !== null) {
      cancelAnimationFrame(animFrameRef.current);
      animFrameRef.current = null;
    }
  }, []);

  // Compute exact uncropped base dimensions preserving naturalWidth / naturalHeight 1:1
  const computeBaseSize = useCallback(
    (vp: Dimensions, nat: Dimensions | null): Dimensions => {
      if (vp.w <= 0 || vp.h <= 0) return { w: 0, h: 0 };
      if (!nat || nat.w <= 0 || nat.h <= 0) return { w: vp.w, h: vp.h };

      const aspect = nat.w / nat.h;
      const fitHeightW = vp.h * aspect;
      const isNarrow = vp.w < 768;

      if (isNarrow && !compact) {
        // Fill screen height cleanly so wide images sweep naturally across smartphone viewports
        if (fitHeightW >= vp.w) {
          return { w: fitHeightW, h: vp.h };
        }
        return { w: vp.w, h: vp.w / aspect };
      }

      // Desktop / compact preview: show complete uncropped image centered in frame
      if (fitHeightW <= vp.w) {
        return { w: fitHeightW, h: vp.h };
      }
      return { w: vp.w, h: vp.w / aspect };
    },
    [compact]
  );

  const clampTransform = useCallback((next: TransformState): TransformState => {
    const vp = viewportSizeRef.current;
    const base = baseSizeRef.current;
    const scale = clamp(next.scale, MIN_SCALE, MAX_SCALE);
    const renderedW = base.w * scale;
    const renderedH = base.h * scale;

    const x =
      renderedW <= vp.w
        ? (vp.w - renderedW) / 2
        : clamp(next.x, vp.w - renderedW, 0);

    const y =
      renderedH <= vp.h
        ? (vp.h - renderedH) / 2
        : clamp(next.y, vp.h - renderedH, 0);

    return { x, y, scale };
  }, []);

  const syncDomTransform = useCallback((t: TransformState) => {
    const stage = stageRef.current;
    if (stage) {
      stage.style.transform = `translate3d(${t.x}px, ${t.y}px, 0) scale(${t.scale})`;
      stage.style.setProperty('--inv-scale', String(1 / t.scale));
    }

    const thumb = thumbRef.current;
    const vp = viewportSizeRef.current;
    const base = baseSizeRef.current;
    const renderedW = base.w * t.scale;
    if (thumb && renderedW > vp.w + 2) {
      const maxScroll = renderedW - vp.w;
      const thumbRatio = clamp(vp.w / renderedW, 0.14, 1);
      const progress = clamp(-t.x / maxScroll, 0, 1);
      thumb.style.width = `${thumbRatio * 100}%`;
      thumb.style.transform = `translate3d(${progress * ((1 - thumbRatio) / thumbRatio) * 100}%, 0, 0)`;
    }
  }, []);

  const applyTransform = useCallback(
    (next: TransformState) => {
      const clamped = clampTransform(next);
      transformRef.current = clamped;
      syncDomTransform(clamped);
      const renderedW = baseSizeRef.current.w * clamped.scale;
      const nextCanPan = renderedW > viewportSizeRef.current.w + 6;
      const nextZoomed = clamped.scale > 1.03;
      setCanPanHorizontal((prev) => (prev === nextCanPan ? prev : nextCanPan));
      setIsZoomed((prev) => (prev === nextZoomed ? prev : nextZoomed));
    },
    [clampTransform, syncDomTransform]
  );

  // Gyroscope controller with zero-re-render RAF updates and touch fusion
  const getTransformSnapshot = useCallback(() => transformRef.current, []);
  const getPanBounds = useCallback(() => {
    const vp = viewportSizeRef.current;
    const base = baseSizeRef.current;
    const scale = transformRef.current.scale;
    return {
      overflowX: Math.max(0, base.w * scale - vp.w),
      overflowY: Math.max(0, base.h * scale - vp.h),
    };
  }, []);

  const handleApplyGyroTransform = useCallback(
    (nextPos: { x: number; y: number }) => {
      const prev = transformRef.current;
      const clamped = clampTransform({
        x: nextPos.x,
        y: nextPos.y,
        scale: prev.scale,
      });
      transformRef.current = clamped;
      syncDomTransform(clamped);
      return { x: clamped.x, y: clamped.y };
    },
    [clampTransform, syncDomTransform]
  );

  const gyro = useGyroscopePan({
    enabledByDefault: isCoarsePointer && !compact,
    getTransform: getTransformSnapshot,
    getPanBounds,
    onApplyGyroTransform: handleApplyGyroTransform,
  });

  const animateToTransform = useCallback(
    (targetRaw: TransformState, durationMs = 220) => {
      stopAnimation();
      gyro.pauseForTouch();
      const start = { ...transformRef.current };
      const target = clampTransform(targetRaw);
      const startedAt = performance.now();

      const step = (now: number) => {
        const elapsed = now - startedAt;
        const p = clamp(elapsed / durationMs, 0, 1);
        const eased = 1 - Math.pow(1 - p, 3);
        const current: TransformState = {
          x: start.x + (target.x - start.x) * eased,
          y: start.y + (target.y - start.y) * eased,
          scale: start.scale + (target.scale - start.scale) * eased,
        };
        transformRef.current = current;
        syncDomTransform(current);
        if (p < 1) {
          animFrameRef.current = requestAnimationFrame(step);
        } else {
          animFrameRef.current = null;
          const renderedW = baseSizeRef.current.w * target.scale;
          const nextCanPan = renderedW > viewportSizeRef.current.w + 6;
          const nextZoomed = target.scale > 1.03;
          setCanPanHorizontal((prev) => (prev === nextCanPan ? prev : nextCanPan));
          setIsZoomed((prev) => (prev === nextZoomed ? prev : nextZoomed));
          gyro.resumeFromTouch();
        }
      };

      animFrameRef.current = requestAnimationFrame(step);
    },
    [clampTransform, gyro, stopAnimation, syncDomTransform]
  );

  // Observe viewport size changes
  useEffect(() => {
    const el = viewportRef.current;
    if (!el) return;

    const update = () => {
      const rect = el.getBoundingClientRect();
      const dims = { w: Math.round(rect.width), h: Math.round(rect.height) };
      viewportSizeRef.current = dims;
      setViewport((prev) => (prev.w === dims.w && prev.h === dims.h ? prev : dims));
    };

    update();
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // Catch already-cached images on mount
  useEffect(() => {
    const img = imgRef.current;
    if (img && img.complete && img.naturalWidth > 0 && img.naturalHeight > 0) {
      setNaturalSize({ w: img.naturalWidth, h: img.naturalHeight });
    }
  }, [section.image]);

  const baseSize = computeBaseSize(viewport, naturalSize);

  // Position image accurately on initial load and re-clamp on resize
  useEffect(() => {
    baseSizeRef.current = baseSize;
    if (viewport.w <= 0 || viewport.h <= 0 || baseSize.w <= 0 || baseSize.h <= 0) return;

    const overflowsX = baseSize.w > viewport.w + 6;
    if (!initializedRef.current && naturalSize) {
      initializedRef.current = true;
      // Start centered when panoramic fits or slightly inset for RTL natural pan exploration
      const initialX = overflowsX ? (viewport.w - baseSize.w) / 2 : (viewport.w - baseSize.w) / 2;
      const initialY = (viewport.h - baseSize.h) / 2;
      applyTransform({ x: initialX, y: initialY, scale: 1 });
      gyro.resumeFromTouch();
    } else {
      applyTransform(transformRef.current);
    }
  }, [baseSize.w, baseSize.h, viewport.w, viewport.h, naturalSize, applyTransform, gyro]);

  // Auto-hide swipe hint cleanly after 4.5s
  useEffect(() => {
    if (!showSwipeHint || !canPanHorizontal) return;
    const t = window.setTimeout(() => setShowSwipeHint(false), 4500);
    return () => window.clearTimeout(t);
  }, [showSwipeHint, canPanHorizontal]);

  // Native non-passive wheel listener for smooth focal-point zoom on desktop/trackpad
  useEffect(() => {
    const el = viewportRef.current;
    if (!el || compact) return;

    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      stopAnimation();
      const rect = el.getBoundingClientRect();
      const fx = e.clientX - rect.left;
      const fy = e.clientY - rect.top;
      const prev = transformRef.current;
      const factor = Math.exp(-e.deltaY * 0.0022);
      const nextScale = clamp(prev.scale * factor, MIN_SCALE, MAX_SCALE);
      const ratio = nextScale / prev.scale;
      applyTransform({
        scale: nextScale,
        x: fx - (fx - prev.x) * ratio,
        y: fy - (fy - prev.y) * ratio,
      });
    };

    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, [applyTransform, compact, stopAnimation]);

  // Clean up pending timers/animations on unmount
  useEffect(() => {
    const g = gestureRef.current;
    return () => {
      stopAnimation();
      if (g.singleTapTimer !== null) window.clearTimeout(g.singleTapTimer);
    };
  }, [stopAnimation]);

  const startInertia = () => {
    const g = gestureRef.current;
    let vx = g.vx;
    let vy = g.vy;
    if (Math.hypot(vx, vy) < STOP_VELOCITY) {
      gyro.resumeFromTouch();
      return;
    }

    let last = performance.now();
    const step = (now: number) => {
      const dt = Math.min(now - last, 32);
      last = now;
      const decay = Math.pow(FRICTION, dt / 16.67);
      vx *= decay;
      vy *= decay;

      const prev = transformRef.current;
      const candidate: TransformState = {
        x: prev.x + vx * dt,
        y: prev.y + vy * dt,
        scale: prev.scale,
      };
      const clamped = clampTransform(candidate);
      if (clamped.x === prev.x) vx = 0;
      if (clamped.y === prev.y) vy = 0;

      transformRef.current = clamped;
      syncDomTransform(clamped);

      if (Math.hypot(vx, vy) > STOP_VELOCITY) {
        animFrameRef.current = requestAnimationFrame(step);
      } else {
        animFrameRef.current = null;
        gyro.resumeFromTouch();
      }
    };

    animFrameRef.current = requestAnimationFrame(step);
  };

  const getLocalPoint = (clientX: number, clientY: number) => {
    const rect = viewportRef.current?.getBoundingClientRect();
    if (!rect) return { x: clientX, y: clientY };
    return { x: clientX - rect.left, y: clientY - rect.top };
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    const target = e.target as HTMLElement;
    if (target.closest('[data-viewer-hud="true"]')) return;

    stopAnimation();
    gyro.pauseForTouch();
    const g = gestureRef.current;
    pointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });

    if (pointersRef.current.size === 1) {
      g.startX = e.clientX;
      g.startY = e.clientY;
      g.lastX = e.clientX;
      g.lastY = e.clientY;
      g.lastTime = performance.now();
      g.startTx = transformRef.current.x;
      g.startTy = transformRef.current.y;
      g.vx = 0;
      g.vy = 0;
      g.moved = false;
      g.wasPinch = false;
      g.capturedPointerId = null;
    } else if (pointersRef.current.size === 2) {
      const [p1, p2] = Array.from(pointersRef.current.values());
      const dist = Math.hypot(p2.x - p1.x, p2.y - p1.y) || 1;
      const mid = getLocalPoint((p1.x + p2.x) / 2, (p1.y + p2.y) / 2);
      const t = transformRef.current;

      g.wasPinch = true;
      g.moved = true;
      g.vx = 0;
      g.vy = 0;
      g.pinchStartDist = dist;
      g.pinchStartScale = t.scale;
      g.pinchAnchorImgX = (mid.x - t.x) / t.scale;
      g.pinchAnchorImgY = (mid.y - t.y) / t.scale;

      if (showSwipeHint) setShowSwipeHint(false);
      setIsActivelyGesturing(true);
      try {
        viewportRef.current?.setPointerCapture(e.pointerId);
      } catch {
        // Safe fallback if browser declines capture
      }
    }
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!pointersRef.current.has(e.pointerId)) return;
    pointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    const g = gestureRef.current;

    if (pointersRef.current.size === 2 && g.wasPinch) {
      const [p1, p2] = Array.from(pointersRef.current.values());
      const dist = Math.hypot(p2.x - p1.x, p2.y - p1.y) || 1;
      const mid = getLocalPoint((p1.x + p2.x) / 2, (p1.y + p2.y) / 2);
      const nextScale = clamp(g.pinchStartScale * (dist / g.pinchStartDist), MIN_SCALE, MAX_SCALE);

      const clamped = clampTransform({
        scale: nextScale,
        x: mid.x - g.pinchAnchorImgX * nextScale,
        y: mid.y - g.pinchAnchorImgY * nextScale,
      });
      transformRef.current = clamped;
      syncDomTransform(clamped);
      return;
    }

    if (pointersRef.current.size === 1) {
      const totalDx = e.clientX - g.startX;
      const totalDy = e.clientY - g.startY;
      const dist = Math.hypot(totalDx, totalDy);

      if (!g.moved && dist > DRAG_THRESHOLD_PX) {
        g.moved = true;
        setIsActivelyGesturing(true);
        if (showSwipeHint) setShowSwipeHint(false);
        if (g.singleTapTimer !== null) {
          window.clearTimeout(g.singleTapTimer);
          g.singleTapTimer = null;
        }
        g.startX = e.clientX;
        g.startY = e.clientY;
        g.startTx = transformRef.current.x;
        g.startTy = transformRef.current.y;
        try {
          viewportRef.current?.setPointerCapture(e.pointerId);
          g.capturedPointerId = e.pointerId;
        } catch {
          // Ignore if element cannot capture
        }
      }

      if (g.moved) {
        const now = performance.now();
        const dt = Math.max(now - g.lastTime, 4);
        const instVx = (e.clientX - g.lastX) / dt;
        const instVy = (e.clientY - g.lastY) / dt;
        g.vx = g.vx * 0.55 + instVx * 0.45;
        g.vy = g.vy * 0.55 + instVy * 0.45;
        g.lastX = e.clientX;
        g.lastY = e.clientY;
        g.lastTime = now;

        const clamped = clampTransform({
          scale: transformRef.current.scale,
          x: g.startTx + (e.clientX - g.startX),
          y: g.startTy + (e.clientY - g.startY),
        });
        transformRef.current = clamped;
        syncDomTransform(clamped);
      }
    }
  };

  const finishPointer = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!pointersRef.current.has(e.pointerId)) return;
    pointersRef.current.delete(e.pointerId);
    const g = gestureRef.current;

    if (g.capturedPointerId === e.pointerId) {
      try {
        viewportRef.current?.releasePointerCapture(e.pointerId);
      } catch {
        // Ignore
      }
      g.capturedPointerId = null;
    }

    if (pointersRef.current.size === 1) {
      const remaining = Array.from(pointersRef.current.values())[0];
      g.startX = remaining.x;
      g.startY = remaining.y;
      g.lastX = remaining.x;
      g.lastY = remaining.y;
      g.startTx = transformRef.current.x;
      g.startTy = transformRef.current.y;
      g.vx = 0;
      g.vy = 0;
      return;
    }

    if (pointersRef.current.size === 0) {
      const didGesture = g.moved || g.wasPinch;
      if (didGesture) {
        g.lastSuppressClickAt = performance.now();
        const renderedW = baseSizeRef.current.w * transformRef.current.scale;
        const nextCanPan = renderedW > viewportSizeRef.current.w + 6;
        const nextZoomed = transformRef.current.scale > 1.03;
        setCanPanHorizontal((prev) => (prev === nextCanPan ? prev : nextCanPan));
        setIsZoomed((prev) => (prev === nextZoomed ? prev : nextZoomed));
        if (!g.wasPinch) {
          startInertia();
        } else {
          gyro.resumeFromTouch();
        }
      } else {
        gyro.resumeFromTouch();
      }
      g.moved = false;
      g.wasPinch = false;
      setIsActivelyGesturing(false);
    }
  };

  const handleClickCapture = (e: React.MouseEvent<HTMLDivElement>) => {
    const g = gestureRef.current;
    if (g.moved || g.wasPinch || performance.now() - g.lastSuppressClickAt < CLICK_SUPPRESS_MS) {
      e.stopPropagation();
      e.preventDefault();
    }
  };

  const handleBackgroundClick = (e: React.MouseEvent<HTMLDivElement>) => {
    const target = e.target as HTMLElement;
    if (target.closest('[data-hotspot="true"]') || target.closest('[data-viewer-hud="true"]')) {
      return;
    }

    if (showSwipeHint) setShowSwipeHint(false);

    const g = gestureRef.current;
    const now = performance.now();
    const isDoubleTap =
      !compact &&
      now - g.lastTapAt < DOUBLE_TAP_MS &&
      Math.hypot(e.clientX - g.lastTapX, e.clientY - g.lastTapY) < DOUBLE_TAP_DIST_PX;

    if (isDoubleTap) {
      if (g.singleTapTimer !== null) {
        window.clearTimeout(g.singleTapTimer);
        g.singleTapTimer = null;
      }
      g.lastTapAt = 0;

      const prev = transformRef.current;
      const targetScale = prev.scale > 1.35 ? 1 : 2.2;
      const local = getLocalPoint(e.clientX, e.clientY);
      const ratio = targetScale / prev.scale;
      animateToTransform({
        scale: targetScale,
        x: local.x - (local.x - prev.x) * ratio,
        y: local.y - (local.y - prev.y) * ratio,
      });
      return;
    }

    g.lastTapAt = now;
    g.lastTapX = e.clientX;
    g.lastTapY = e.clientY;

    if (openProductId) {
      onCloseProduct();
      return;
    }

    if (!isMouseHovered) {
      if (g.singleTapTimer !== null) window.clearTimeout(g.singleTapTimer);
      g.singleTapTimer = window.setTimeout(() => {
        setTouchPinsVisible((prev) => !prev);
        g.singleTapTimer = null;
      }, compact ? 0 : DOUBLE_TAP_MS);
    }
  };

  const handleZoomStep = (deltaMultiplier: number) => {
    const prev = transformRef.current;
    const vp = viewportSizeRef.current;
    const fx = vp.w / 2;
    const fy = vp.h / 2;
    const nextScale = clamp(prev.scale * deltaMultiplier, MIN_SCALE, MAX_SCALE);
    const ratio = nextScale / prev.scale;
    animateToTransform({
      scale: nextScale,
      x: fx - (fx - prev.x) * ratio,
      y: fy - (fy - prev.y) * ratio,
    });
  };

  const handleResetView = () => {
    const vp = viewportSizeRef.current;
    const base = baseSizeRef.current;
    animateToTransform({
      scale: 1,
      x: (vp.w - base.w) / 2,
      y: (vp.h - base.h) / 2,
    });
  };

  const hasOpenInScene = section.products.some((p) => p.id === openProductId);
  const pinsVisible = isMouseHovered || touchPinsVisible || hasOpenInScene;

  return (
    <div
      ref={viewportRef}
      dir="ltr"
      onPointerEnter={(e) => {
        if (e.pointerType === 'mouse') setIsMouseHovered(true);
      }}
      onPointerLeave={(e) => {
        if (e.pointerType === 'mouse') setIsMouseHovered(false);
        finishPointer(e);
      }}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={finishPointer}
      onPointerCancel={finishPointer}
      onClickCapture={handleClickCapture}
      onClick={handleBackgroundClick}
      className={`relative w-full h-full overflow-hidden bg-slate-950 touch-none select-none ${
        canPanHorizontal || isZoomed
          ? isActivelyGesturing
            ? 'cursor-grabbing'
            : 'cursor-grab'
          : 'cursor-default'
      }`}
    >
      {!imageFailed && section.image && !naturalSize && (
        <div
          aria-hidden="true"
          className="absolute inset-0 flex items-center justify-center bg-slate-950 z-10 pointer-events-none"
        >
          <div className="w-8 h-8 rounded-full border-2 border-white/20 border-t-white animate-spin" />
        </div>
      )}

      {imageFailed || !section.image ? (
        <div
          dir="rtl"
          className="w-full h-full flex flex-col items-center justify-center bg-gradient-to-br from-slate-900 to-slate-800 text-slate-300 gap-3 p-6"
        >
          <ImageOff size={32} className="text-slate-400" />
          <span className="text-sm font-semibold">{section.name}</span>
        </div>
      ) : (
        <div
          ref={stageRef}
          className="absolute top-0 left-0 origin-top-left will-change-transform"
          style={{
            width: baseSize.w > 0 ? `${baseSize.w}px` : '100%',
            height: baseSize.h > 0 ? `${baseSize.h}px` : '100%',
            backfaceVisibility: 'hidden',
            contain: 'layout style',
            ['--inv-scale' as string]: '1',
          }}
        >
          <img
            ref={imgRef}
            src={section.image}
            alt={section.name}
            draggable={false}
            decoding="async"
            fetchPriority="high"
            referrerPolicy="no-referrer"
            onLoad={(e) => {
              const img = e.currentTarget;
              if (img.naturalWidth > 0 && img.naturalHeight > 0) {
                setNaturalSize({ w: img.naturalWidth, h: img.naturalHeight });
              }
            }}
            onError={onImageError}
            className="w-full h-full object-fill block select-none pointer-events-none"
          />

          {/* Subtle edge vignette inside stage */}
          <div className="absolute inset-0 bg-gradient-to-t from-black/35 via-transparent to-black/20 pointer-events-none" />

          {/* Exact-coordinate hotspot layer (dims softly during active pan/pinch to avoid visual clutter) */}
          <div
            className={`absolute inset-0 z-20 transition-opacity duration-150 ${
              !pinsVisible
                ? 'opacity-0 pointer-events-none'
                : isActivelyGesturing
                  ? 'opacity-30 pointer-events-none'
                  : 'opacity-100'
            }`}
          >
            {section.products.map((product) => (
              <ProductNode
                key={product.id}
                product={product}
                currency={currency}
                accentColor={accentColor}
                variant="spotlight"
                inverseScaled
                compact={compact}
                hideInlineCard={isMobileViewport}
                interactive={pinsVisible && !isActivelyGesturing}
                isOpen={openProductId === product.id}
                onToggle={() => onToggleProduct(product.id)}
                onAddToCart={onAddToCart}
              />
            ))}
          </div>
        </div>
      )}

      {/* iOS explicit Gyroscope permission CTA OR subtle swipe guide on wide scenes */}
      {!compact && !imageFailed && Boolean(section.image) && gyro.statusMessage ? (
        <div
          dir="rtl"
          className="pointer-events-none absolute top-16 left-1/2 -translate-x-1/2 z-30 flex items-center gap-2 px-4 py-2 rounded-xl bg-slate-950/85 backdrop-blur-md border border-white/15 text-white text-xs font-semibold whitespace-nowrap shadow-xl max-w-[92vw] truncate"
        >
          <Compass size={15} className="text-white/85 shrink-0" />
          <span className="truncate">{gyro.statusMessage}</span>
        </div>
      ) : !compact &&
        canPanHorizontal &&
        gyro.requiresExplicitPermission &&
        !gyro.enabled &&
        showSwipeHint ? (
        <button
          type="button"
          data-viewer-hud="true"
          dir="rtl"
          onClick={() => void gyro.toggleGyro()}
          className="absolute top-16 left-1/2 -translate-x-1/2 z-30 flex items-center gap-2 px-4 min-h-[44px] rounded-xl bg-slate-950/85 hover:bg-slate-900 backdrop-blur-md border border-white/20 text-white text-xs font-bold whitespace-nowrap shadow-xl cursor-pointer transition-colors"
        >
          <Compass size={15} className="shrink-0" />
          <span>تفعيل التحرك بحركة الهاتف</span>
        </button>
      ) : !compact && canPanHorizontal && showSwipeHint ? (
        <div
          dir="rtl"
          className="pointer-events-none absolute top-16 left-1/2 -translate-x-1/2 z-30 flex items-center gap-2 px-3.5 py-2 rounded-xl bg-slate-950/75 backdrop-blur-md border border-white/15 text-white text-xs font-semibold whitespace-nowrap shadow-lg"
        >
          <MoveHorizontal size={15} className="text-white/80 shrink-0" />
          <span>
            {gyro.enabled
              ? 'حرّك هاتفك أو اسحب للتجول'
              : 'اسحب يميناً ويساراً للتجول في المشهد'}
          </span>
        </div>
      ) : null}

      {/* Horizontal panoramic viewport position track */}
      {!compact && canPanHorizontal && (
        <div
          aria-hidden="true"
          className={`pointer-events-none absolute left-1/2 -translate-x-1/2 z-30 w-28 sm:w-36 h-1 rounded-full bg-white/25 overflow-hidden backdrop-blur-sm ${
            hasMultipleScenes ? 'bottom-[74px]' : 'bottom-6'
          }`}
        >
          <div
            ref={thumbRef}
            className="h-full rounded-full bg-white will-change-transform"
          />
        </div>
      )}

      {/* Ergonomic right-side thumb dock: Gyroscope, Pin Visibility & Zoom Controls */}
      {!compact && !imageFailed && Boolean(section.image) && (
        <div
          data-viewer-hud="true"
          className="absolute bottom-20 right-3 sm:bottom-6 sm:right-5 z-30 flex flex-col bg-slate-950/85 backdrop-blur-md border border-white/15 rounded-xl overflow-hidden shadow-xl"
        >
          {gyro.supported && (
            <button
              type="button"
              onClick={() => void gyro.toggleGyro()}
              aria-label={gyro.enabled ? 'إيقاف الجيروسكوب' : 'تفعيل الجيروسكوب'}
              aria-pressed={gyro.enabled}
              title={gyro.enabled ? 'إيقاف التحرك بحركة الهاتف' : 'التحرك بحركة الهاتف'}
              className={`w-11 h-11 sm:w-10 sm:h-10 flex items-center justify-center transition-colors cursor-pointer ${
                gyro.enabled
                  ? 'bg-white text-slate-950'
                  : 'text-white hover:bg-white/10 active:bg-white/15'
              }`}
            >
              <Compass size={17} />
            </button>
          )}

          {gyro.enabled && (
            <button
              type="button"
              onClick={gyro.recalibrate}
              aria-label="توسيط نقطة الارتكاز"
              title="إعادة توسيط الاتجاه"
              className="w-11 h-11 sm:w-10 sm:h-10 flex items-center justify-center text-white border-t border-white/10 hover:bg-white/10 active:bg-white/15 transition-colors cursor-pointer"
            >
              <Crosshair size={16} />
            </button>
          )}

          {section.products.length > 0 && (
            <button
              type="button"
              onClick={() => setTouchPinsVisible((prev) => !prev)}
              aria-label={pinsVisible ? 'إخفاء نقاط المنتجات' : 'إظهار نقاط المنتجات'}
              aria-pressed={pinsVisible}
              title={pinsVisible ? 'إخفاء النقاط' : 'إظهار النقاط'}
              className={`w-11 h-11 sm:w-10 sm:h-10 flex items-center justify-center text-white ${
                gyro.supported ? 'border-t border-white/10' : ''
              } hover:bg-white/10 active:bg-white/15 transition-colors cursor-pointer`}
            >
              {pinsVisible ? <Eye size={16} /> : <EyeOff size={16} />}
            </button>
          )}

          <button
            type="button"
            onClick={() => handleZoomStep(1.45)}
            aria-label="تكبير الصورة"
            className="w-11 h-11 sm:w-10 sm:h-10 flex items-center justify-center text-white border-t border-white/10 hover:bg-white/10 active:bg-white/15 transition-colors cursor-pointer"
          >
            <Plus size={17} />
          </button>
          <button
            type="button"
            onClick={() => handleZoomStep(1 / 1.45)}
            disabled={!isZoomed}
            aria-label="تصغير الصورة"
            className="w-11 h-11 sm:w-10 sm:h-10 flex items-center justify-center text-white border-t border-white/10 hover:bg-white/10 active:bg-white/15 disabled:opacity-35 disabled:cursor-not-allowed transition-colors cursor-pointer"
          >
            <Minus size={17} />
          </button>
          {isZoomed && (
            <button
              type="button"
              onClick={handleResetView}
              aria-label="إعادة الضبط"
              className="w-11 h-11 sm:w-10 sm:h-10 flex items-center justify-center text-white border-t border-white/10 hover:bg-white/10 active:bg-white/15 transition-colors cursor-pointer"
            >
              <RotateCcw size={16} />
            </button>
          )}
        </div>
      )}
    </div>
  );
};
