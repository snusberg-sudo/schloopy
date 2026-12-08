import type { ScreenPoint } from "../core/geometry";

/** Pan in client px; the world layer is drawn as translate(pan) scale(zoom) from its top-left. */
export type View = { panX: number; panY: number; zoom: number };

export const MIN_ZOOM = 0.25;
export const MAX_ZOOM = 3;

const clamp = (n: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, n));

/** Scale by `factor` (clamped) so the canvas point under `cursor` (viewport px) stays put. */
export function zoomAt(v: View, cursor: { x: number; y: number }, factor: number): View {
  const zoom = clamp(v.zoom * factor, MIN_ZOOM, MAX_ZOOM);
  const ratio = zoom / v.zoom;
  return {
    zoom,
    panX: cursor.x - (cursor.x - v.panX) * ratio,
    panY: cursor.y - (cursor.y - v.panY) * ratio,
  };
}

/** Viewport-relative client px -> unscaled canvas px (the screen space of worldToScreen). */
export function clientToScreen(v: View, client: { x: number; y: number }): ScreenPoint {
  return { sx: (client.x - v.panX) / v.zoom, sy: (client.y - v.panY) / v.zoom };
}
