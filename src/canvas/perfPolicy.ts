/**
 * Which of the spec's performance fallbacks (§5.3) the canvas uses, plus the
 * compositing requirement the spike found. Decided by the Task 6 spike:
 * docs/superpowers/notes/2026-12-08-perf-spike.md.
 */
export const PERF_POLICY: {
  /**
   * Give each figure host its own compositing layer (will-change: transform).
   * Required: without it WebKit pans at ~37 fps. The other values hold only with
   * this on; without it, even all three fallbacks leave WebKit below 55 fps.
   */
  layerPerFigure: boolean;
  /**
   * The layer hint applies only while view.zoom <= this, in every engine (no
   * engine sniffing). Chromium draws a composited figure host under the scaled
   * world soft at any zoom above 1, and no refresh fixes it, so the hint should
   * stop as low as possible. WebKit needs it while many figures are in view:
   * without it, pan at 1.45× is ~50 fps, at 1.5× ~56–61, at 2× 98 (Task 8, perf
   * notes (f)). 1.5 is the lowest value where every zoom above it pans ≥ 55 fps,
   * so Chromium is soft between 1× and 1.5×.
   */
  layerMaxZoom: number;
  /** Hold the figure animation loop during an active pan, zoom or drag; resume on release. */
  pauseDuringInteraction: boolean;
  /** Unmount figures outside the viewport (plus margin). */
  unmountOffscreen: boolean;
  /** Below this zoom, show a static rest-pose snapshot instead of the live figure; null = never. */
  snapshotBelowZoom: number | null;
} = {
  layerPerFigure: true,
  layerMaxZoom: 1.5,
  pauseDuringInteraction: true,
  unmountOffscreen: false,
  snapshotBelowZoom: null,
};
