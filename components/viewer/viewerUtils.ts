import { sanitizeProductUrl } from '../../utils/productVariants';

export interface Dimensions {
  w: number;
  h: number;
}

export interface TransformState {
  x: number;
  y: number;
  scale: number;
}

export const MIN_SCALE = 1;
export const MAX_SCALE = 4;
export const DRAG_THRESHOLD_PX = 6;
export const CLICK_SUPPRESS_MS = 280;
export const DOUBLE_TAP_MS = 260;
export const DOUBLE_TAP_DIST_PX = 30;
export const FRICTION = 0.935;
export const STOP_VELOCITY = 0.03;

export const sanitizeExternalUrl = sanitizeProductUrl;

export const clamp = (val: number, min: number, max: number) => Math.min(Math.max(val, min), max);
