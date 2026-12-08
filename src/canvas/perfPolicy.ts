/**
 * Which of the spec's performance fallbacks (§5.3) the canvas uses. Decided by
 * the Task 6 spike: docs/superpowers/notes/2026-12-08-perf-spike.md.
 *
 * These values hold only if every figure host has its own compositing layer
 * (`will-change: transform`). Without it, WebKit pans at ~37 fps even with all
 * three fallbacks on. See the notes for the numbers and for the Chromium caveat.
 */
export const PERF_POLICY: {
  /** Hold the figure animation loop during an active pan, zoom or drag; resume on release. */
  pauseDuringInteraction: boolean;
  /** Unmount figures outside the viewport (plus margin). */
  unmountOffscreen: boolean;
  /** Below this zoom, show a static rest-pose snapshot instead of the live figure; null = never. */
  snapshotBelowZoom: number | null;
} = {
  pauseDuringInteraction: true,
  unmountOffscreen: false,
  snapshotBelowZoom: null,
};
