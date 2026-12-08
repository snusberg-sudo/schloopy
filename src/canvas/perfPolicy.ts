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
  /** Hold the figure animation loop during an active pan, zoom or drag; resume on release. */
  pauseDuringInteraction: boolean;
  /** Unmount figures outside the viewport (plus margin). */
  unmountOffscreen: boolean;
  /** Below this zoom, show a static rest-pose snapshot instead of the live figure; null = never. */
  snapshotBelowZoom: number | null;
} = {
  layerPerFigure: true,
  pauseDuringInteraction: true,
  unmountOffscreen: false,
  snapshotBelowZoom: null,
};
