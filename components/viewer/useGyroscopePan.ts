import { useCallback, useEffect, useRef, useState } from 'react';
import type { TransformState } from './viewerUtils';

interface OrientationSnapshot {
  alpha: number;
  beta: number;
  gamma: number;
}

interface DeviceOrientationEventWithPermission {
  requestPermission?: () => Promise<'granted' | 'denied'>;
}

interface UseGyroscopePanOptions {
  enabledByDefault?: boolean;
  getTransform: () => TransformState;
  getPanBounds: () => { overflowX: number; overflowY: number };
  onApplyGyroTransform: (next: { x: number; y: number }) => { x: number; y: number };
  onDisabledNotice?: () => void;
}

const normalizeAngleDeg = (deg: number): number => {
  let d = ((deg + 180) % 360 + 360) % 360 - 180;
  if (d === -180) d = 180;
  return d;
};

const getScreenAngle = (): number => {
  if (typeof window === 'undefined') return 0;
  if (window.screen?.orientation && typeof window.screen.orientation.angle === 'number') {
    return window.screen.orientation.angle;
  }
  const legacy = (window as unknown as { orientation?: number }).orientation;
  return typeof legacy === 'number' ? legacy : 0;
};

export function useGyroscopePan({
  enabledByDefault = false,
  getTransform,
  getPanBounds,
  onApplyGyroTransform,
}: UseGyroscopePanOptions) {
  const supported =
    typeof window !== 'undefined' && typeof window.DeviceOrientationEvent !== 'undefined';

  const requiresExplicitPermission =
    supported &&
    typeof (window.DeviceOrientationEvent as unknown as DeviceOrientationEventWithPermission)
      .requestPermission === 'function';

  const [enabled, setEnabled] = useState<boolean>(
    () => Boolean(enabledByDefault && supported && !requiresExplicitPermission)
  );
  const [statusMessage, setStatusMessage] = useState<string | null>(null);

  const rawRef = useRef<OrientationSnapshot | null>(null);
  const baseOrientationRef = useRef<OrientationSnapshot | null>(null);
  const anchorTransformRef = useRef<{ x: number; y: number }>({ x: 0, y: 0 });
  const smoothedDeltaRef = useRef<{ dx: number; dy: number }>({ dx: 0, dy: 0 });
  const lastEmittedRef = useRef<{ x: number; y: number }>({ x: Number.NaN, y: Number.NaN });
  const pausedRef = useRef(false);
  const manualActivationRef = useRef(false);
  const rafRef = useRef<number | null>(null);
  const messageTimerRef = useRef<number | null>(null);
  const sensorWatchTimerRef = useRef<number | null>(null);

  const showTempMessage = useCallback((msg: string, duration = 2600) => {
    setStatusMessage(msg);
    if (messageTimerRef.current !== null) {
      window.clearTimeout(messageTimerRef.current);
    }
    messageTimerRef.current = window.setTimeout(() => {
      setStatusMessage(null);
      messageTimerRef.current = null;
    }, duration);
  }, []);

  const recalibrate = useCallback(() => {
    const t = getTransform();
    anchorTransformRef.current = { x: t.x, y: t.y };
    smoothedDeltaRef.current = { dx: 0, dy: 0 };
    lastEmittedRef.current = { x: t.x, y: t.y };
    if (rawRef.current) {
      baseOrientationRef.current = { ...rawRef.current };
    } else {
      baseOrientationRef.current = null;
    }
  }, [getTransform]);

  const pauseForTouch = useCallback(() => {
    pausedRef.current = true;
  }, []);

  const resumeFromTouch = useCallback(() => {
    pausedRef.current = false;
    recalibrate();
  }, [recalibrate]);

  const stopLoop = useCallback(() => {
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
  }, []);

  useEffect(() => {
    if (!enabled || !supported) {
      stopLoop();
      return;
    }

    let receivedValidSample = false;

    const onOrientation = (ev: DeviceOrientationEvent) => {
      if (ev.alpha === null && ev.beta === null && ev.gamma === null) return;
      const sample: OrientationSnapshot = {
        alpha: typeof ev.alpha === 'number' && Number.isFinite(ev.alpha) ? ev.alpha : 0,
        beta: typeof ev.beta === 'number' && Number.isFinite(ev.beta) ? ev.beta : 0,
        gamma: typeof ev.gamma === 'number' && Number.isFinite(ev.gamma) ? ev.gamma : 0,
      };
      receivedValidSample = true;
      rawRef.current = sample;
      if (!baseOrientationRef.current) {
        const t = getTransform();
        anchorTransformRef.current = { x: t.x, y: t.y };
        baseOrientationRef.current = { ...sample };
      }
    };

    window.addEventListener('deviceorientation', onOrientation, true);

    sensorWatchTimerRef.current = window.setTimeout(() => {
      if (!receivedValidSample) {
        setEnabled(false);
        if (manualActivationRef.current) {
          showTempMessage('مستشعر الحركة غير متاح في هذا المتصفح — يمكنك السحب باللمس بسلاسة');
        }
        manualActivationRef.current = false;
      }
    }, 1400);

    const tick = () => {
      if (!pausedRef.current && rawRef.current && baseOrientationRef.current) {
        const raw = rawRef.current;
        const base = baseOrientationRef.current;
        const screenAngle = getScreenAngle();

        const dAlpha = normalizeAngleDeg(raw.alpha - base.alpha);
        const dBeta = raw.beta - base.beta;
        const dGamma = raw.gamma - base.gamma;

        let pitchDeg = dBeta;
        if (screenAngle === 90) {
          pitchDeg = -dGamma;
        } else if (screenAngle === -90 || screenAngle === 270) {
          pitchDeg = dGamma;
        } else if (screenAngle === 180) {
          pitchDeg = -dBeta;
        }

        // Fall back smoothly to horizontal tilt (gamma) if compass alpha stays fixed
        const yawDeg =
          Math.abs(dAlpha) > 0.08
            ? dAlpha
            : screenAngle === 0
              ? -dGamma * 0.85
              : 0;

        const { overflowX, overflowY } = getPanBounds();
        const sensX = overflowX > 0 ? Math.max(9, Math.min(24, overflowX / 68)) : 6;
        const sensY = overflowY > 0 ? Math.max(7, Math.min(18, overflowY / 58)) : 6;

        const targetDx = yawDeg * sensX;
        const targetDy = pitchDeg * sensY;

        // Low-pass exponential smoothing eliminates micro-jitter at 60-120Hz
        const s = smoothedDeltaRef.current;
        s.dx += (targetDx - s.dx) * 0.18;
        s.dy += (targetDy - s.dy) * 0.18;

        const desiredX = anchorTransformRef.current.x + s.dx;
        const desiredY = anchorTransformRef.current.y + s.dy;

        if (
          Number.isNaN(lastEmittedRef.current.x) ||
          Math.abs(desiredX - lastEmittedRef.current.x) > 0.12 ||
          Math.abs(desiredY - lastEmittedRef.current.y) > 0.12
        ) {
          const applied = onApplyGyroTransform({ x: desiredX, y: desiredY });
          lastEmittedRef.current = applied;

          // Prevent dead-zone lag when panning past the scene edge and turning back
          if (Math.abs(applied.x - desiredX) > 0.5) {
            anchorTransformRef.current.x = applied.x - s.dx;
          }
          if (Math.abs(applied.y - desiredY) > 0.5) {
            anchorTransformRef.current.y = applied.y - s.dy;
          }
        }
      }

      rafRef.current = requestAnimationFrame(tick);
    };

    rafRef.current = requestAnimationFrame(tick);

    return () => {
      window.removeEventListener('deviceorientation', onOrientation, true);
      if (sensorWatchTimerRef.current !== null) {
        window.clearTimeout(sensorWatchTimerRef.current);
        sensorWatchTimerRef.current = null;
      }
      stopLoop();
    };
  }, [enabled, getPanBounds, getTransform, onApplyGyroTransform, showTempMessage, stopLoop, supported]);

  useEffect(() => {
    return () => {
      if (messageTimerRef.current !== null) {
        window.clearTimeout(messageTimerRef.current);
      }
      if (sensorWatchTimerRef.current !== null) {
        window.clearTimeout(sensorWatchTimerRef.current);
      }
      stopLoop();
    };
  }, [stopLoop]);

  const toggleGyro = useCallback(async () => {
    if (!supported) {
      showTempMessage('مستشعر الحركة غير مدعوم في هذا المتصفح');
      return;
    }

    if (enabled) {
      manualActivationRef.current = false;
      setEnabled(false);
      showTempMessage('تم إيقاف التحرك بحركة الهاتف', 1800);
      return;
    }

    manualActivationRef.current = true;
    const reqPerm = (
      window.DeviceOrientationEvent as unknown as DeviceOrientationEventWithPermission
    ).requestPermission;

    if (typeof reqPerm === 'function') {
      try {
        const res = await reqPerm();
        if (res !== 'granted') {
          manualActivationRef.current = false;
          showTempMessage('يرجى السماح بالوصول لمستشعر الحركة من إعدادات المتصفح');
          return;
        }
      } catch {
        manualActivationRef.current = false;
        showTempMessage('تعذر طلب إذن مستشعر الحركة على هذا الجهاز');
        return;
      }
    }

    recalibrate();
    pausedRef.current = false;
    setEnabled(true);
    showTempMessage('تم تفعيل الجيروسكوب — حرّك هاتفك لاستكشاف المشهد', 2400);
  }, [enabled, recalibrate, showTempMessage, supported]);

  const manualRecalibrate = useCallback(() => {
    recalibrate();
    showTempMessage('تم توسيط نقطة الارتكاز', 1400);
  }, [recalibrate, showTempMessage]);

  return {
    supported,
    enabled,
    requiresExplicitPermission,
    statusMessage,
    toggleGyro,
    recalibrate: manualRecalibrate,
    pauseForTouch,
    resumeFromTouch,
  };
}
