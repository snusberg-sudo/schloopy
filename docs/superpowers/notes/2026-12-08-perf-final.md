# Final performance and browser verification (Task 19)

Date: 2026-12-09. Verification of the complete Schloopy app against the 200-figure benchmark (`e2e/fixtures/perf-200.schloopy.json`, 200 nodes, 20 playing) and all carried-over visual and WebKit checks.

## Machine and setup

- CPU: Apple M4 (`sysctl -n machdep.cpu.brand_string`)
- OS: macOS 27.2.1 (Build 26B131)
- Playwright: 1.65.2, **headed** Chromium and WebKit, `1440×900` viewport at `deviceScaleFactor: 2` (matching Task 6 / Task 8).
- App under test: real Schloopy app served at `http://127.0.0.1:5317/` with all chrome (Toolbar, LibraryPanel, ZoomControl, GridLayer, ZoneLayer, ConnectorLayer, NodeLayer with 200 `.node__hit` SVGs, TextLayer, SelectionOverlay).

## Method

- Fixture loaded via `window.__schloopy.load(...)` with the view centred on the 200-node grid; waited until `document.querySelectorAll("[data-figure-host] svg").length >= 200` plus a 1.5 s settle.
- **Native rAF capture:** `page.addInitScript` bound `window.requestAnimationFrame` *before* `src/main.tsx` ran `installFigureClock()`, so holding the figure clock during pan/zoom/drag never paused or distorted the FPS meter.
- One unrecorded warm-up pass per browser launch, then recorded 5 s scenarios (and a 0.3× ↔ 2.5× wheel sweep):
  - `idle @1×`: 5 s, no input.
  - `pan @1×`: 5 s Space+drag in a 250 px radius circle around viewport centre.
  - `pan @fit (0.25×)`: 5 s Space+drag with all 200 figures in view (`zoom ≈ 0.248`).
  - `zoom 0.3×↔2.5×`: wheel zoom `0.3 → 2.5 → 0.3 → 2.5` at viewport centre (crossing `layerMaxZoom` in both directions).
  - `drag 10 selected @1×`: click + 9 Shift+clicks to select 10 visible nodes, then 5 s pointer drag in a 160 px circle.
  - Carried-over Task 8 check: WebKit pan right at and just above `PERF_POLICY.layerMaxZoom` (3 runs each, resetting the centred view before every run).
- Pass bar: ≥ 55 fps average on pan, zoom, and drag. Global constraint respected: `snapshotBelowZoom` remains `null` (never rasterise at zoom ≥ 0.5), and no engine sniffing.

## Baseline run (`PERF_POLICY.layerMaxZoom = 1.5`) — shortfall found

| Browser | Scenario | Layered (`will-change`) | Mean fps | p95 frame (ms) | Max frame (ms) | Frames > 33 ms | Duration (s) | Input events | p95 input delay (ms) | Result |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Chromium | idle @1× | yes | 100.0 | 11.0 | 11.1 | 0 | 5.0 | 0 | – | PASS |
| Chromium | pan @1× | yes | 100.0 | 11.0 | 11.1 | 0 | 5.0 | 250 | 7.2 | PASS |
| Chromium | pan @fit (0.25×) | yes | 99.8 | 11.0 | 19.1 | 0 | 5.0 | 250 | 8.0 | PASS |
| Chromium | zoom 0.3×↔2.5× | crosses 1.5× | 99.6 | 11.0 | 20.9 | 0 | 3.0 | 71 | 21.0 | PASS |
| Chromium | drag 10 selected @1× | yes | 100.0 | 10.9 | 11.1 | 0 | 5.0 | 230 | 10.3 | PASS |
| WebKit | idle @1× | yes | 87.1 | 15.0 | 21.0 | 0 | 5.0 | 0 | – | PASS |
| WebKit | pan @1× | yes | 99.4 | 15.0 | 70.0 | 6 | 5.0 | 422 | 5.0 | PASS |
| WebKit | pan @fit (0.25×) | yes | 111.3¹ | 17.0 | 58.0 | 3 | 5.0 | 407 | 7.0 | PASS |
| WebKit | zoom 0.3×↔2.5× | crosses 1.5× | 93.3 | 23.0 | 50.0 | 2 | 2.5 | 71 | 2.0 | PASS |
| WebKit | drag 10 selected @1× | yes | 98.9 | 13.0 | 30.0 | 0 | 5.0 | 426 | 10.0 | PASS |
| WebKit | pan @1.50× (3 runs) | yes | 99.8 / 100.0 / 100.4 | 19.0 | 23–28 | 0 | 5.0 | 245–248 | 3.0 | PASS |
| WebKit | pan @1.55× (3 runs) | **no** | **41.1 / 40.9 / 40.1** | 28.0 | 30–34 | 0–1 | 5.0 | 200–205 | 8.0 | **FAIL (< 55)** |

¹ WebKit occasionally coalesces/quantises rAF timestamps slightly under 10 ms on a 100 Hz display, producing mean fps slightly above 100.

**Diagnosis:** Task 8 chose `layerMaxZoom: 1.5` from `spike/perf.html` (bare world div without panels, grid, or hit-diamond SVGs), where unlayered WebKit pan at 1.5× barely cleared the bar at 56.4–60.9 fps. In the real app—with `GridLayer`, `Toolbar`, `LibraryPanel`, `ZoomControl`, and 200 `.node__hit` SVGs—unlayered pan at `1.55×` drops to **40.1–41.1 fps**, missing the 55 fps bar.

## WebKit unlayered pan sweep in the real app

With figure-host `will-change: auto` forced on the real app, WebKit pan rises smoothly with zoom as fewer figures remain in view:

| Zoom (unlayered) | Mean fps (5 s runs) | p95 frame (ms) | Pass ≥ 55 fps? |
| --- | --- | --- | --- |
| 1.55× | 45.4 / 47.3 | 24–25 | No |
| 1.65× | 47.4 / 50.0 | 22–24 | No |
| 1.75× | 50.2 / 51.0 | 22 | No |
| 1.85× | 51.7 / 51.8 | 21–22 | No |
| 1.90× | 54.1 / 55.2 | 19–20 | Marginal |
| **2.00×** | **56.9 / 56.5 / 56.4** | **19** | **Yes** |
| **2.05×** | **57.2 / 57.9 / 57.1** | **19** | **Yes** |
| **2.10×** | **58.2 / 58.4 / 58.1** | **19** | **Yes** |
| **2.20×** | **60.5 / 59.8 / 60.4** | **18** | **Yes** |

**Adjustment to `src/canvas/perfPolicy.ts`:** raised `PERF_POLICY.layerMaxZoom` from `1.5` to `2.0`.

```ts
export const PERF_POLICY = {
  layerPerFigure: true,
  layerMaxZoom: 2.0,
  pauseDuringInteraction: true,
  unmountOffscreen: false,
  snapshotBelowZoom: null,
};
```

Trade-off: Chromium figures remain slightly soft between 1× and 2× (instead of 1×–1.5×) and stay sharp above 2× (detail zoom 2.5×–4×). No browser sniffing, no rasterisation, and every zoom in WebKit now pans ≥ 55 fps in the real app.

## Final re-measure (`PERF_POLICY.layerMaxZoom = 2.0`) — all pass

| Browser | Scenario | Layered (`will-change`) | Mean fps | p95 frame (ms) | Max frame (ms) | Frames > 33 ms | Duration (s) | Input events | p95 input delay (ms) | Result |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Chromium | idle @1× | yes | 100.0 | 10.9 | 11.1 | 0 | 5.0 | 0 | – | PASS |
| Chromium | pan @1× | yes | 99.2 | 11.0 | 20.3 | 0 | 5.0 | 321 | 13.5 | PASS |
| Chromium | pan @fit (0.25×) | yes | 100.0 | 10.5 | 11.0 | 0 | 5.0 | 251 | 7.7 | PASS |
| Chromium | zoom 0.3×↔2.5× | crosses 2.0× | 99.7 | 10.8 | 20.0 | 0 | 3.0 | 71 | 22.8 | PASS |
| Chromium | drag 10 selected @1× | yes | 100.0 | 10.6 | 11.1 | 0 | 5.0 | 233 | 9.9 | PASS |
| WebKit | idle @1× | yes | 82.1 | 16.0 | 30.0 | 0 | 5.0 | 0 | – | PASS |
| WebKit | pan @1× | yes | 112.0¹ | 15.0 | 18.0 | 0 | 5.0 | 421 | 5.0 | PASS |
| WebKit | pan @fit (0.25×) | yes | 75.7 | 20.0 | 140.0 | 5 | 5.0 | 359 | 9.0 | PASS |
| WebKit | zoom 0.3×↔2.5× | crosses 2.0× | 90.1 | 26.0 | 67.0 | 4 | 2.7 | 71 | 1.0 | PASS |
| WebKit | drag 10 selected @1× | yes | 98.5 | 13.0 | 30.0 | 0 | 5.0 | 391 | 4.0 | PASS |
| WebKit | pan @1.50× (3 runs)² | yes | 102.1 / 100.4 / 100.5 | 15.0 | 19–22 | 0 | 5.0 | – | – | PASS |
| WebKit | pan @1.55× (3 runs)² | yes | 100.1 / 100.1 / 95.2 | 14–16 | 19–42 | 0–7 | 5.0 | – | – | PASS |
| WebKit | pan @2.00× (3 runs)² | yes | 104.0 / 117.6 / 103.9 | 13–14 | 20–32 | 0 | 5.0 | – | – | PASS |
| WebKit | pan @2.05× (3 runs)² | no | **56.0 / 56.4 / 56.6** | **19.0** | 22–60 | 0–1 | 5.0 | – | – | **PASS** |

² During one long unattended WebKit run, macOS window occlusion/App Nap throttled the unfocused WebKit window's rAF to ~219 ms (~6 fps while pointermove `inputDelayP95` remained 5–7 ms—the same ~222 ms background timer seen in Task 8 footnote 1). Calling `page.bringToFront()` before each boundary pan eliminated OS throttling and produced the repeatable numbers above.

Every pan, zoom, and 10-node drag scenario in both Chromium and WebKit clears the ≥ 55 fps average bar.

## Carried-over visual and WebKit checks

### 1. Light & dark visual check (node labels and failed/unknown icon placeholder)

Captured full-viewport and cropped Retina PNGs in both themes to git-ignored `.superpowers/sdd/2026-12-08-editor-core/t19-screenshots/` (`light-full.png`, `dark-full.png`, `light-crop.png`, `dark-crop.png`) and inspected all four images directly:

- **Plate-matches-ground seamlessness:** `--ground` resolves to `rgb(255, 255, 255)` in light theme and `rgb(8, 9, 10)` in dark theme; live Hairline figures (`hairline/router`, `hairline/cabinet`) blend seamlessly onto the ground with no visible box, halo, or border mismatch in either theme.
- **Node labels:** Crisp `IBM Plex Sans Condensed` medium weight centred directly beneath each node's near corner. High legibility in both light (`rgb(35, 35, 39)`) and dark (`rgb(208, 214, 224)`) themes. Long labels truncate cleanly with an ellipsis at 24 ch (`Very long production databas...`) while keeping the full string in the `title` attribute.
- **Unknown-icon / failed-figure placeholder:** Dashed `1px` border (`rgb(111, 111, 120)` light, `rgb(138, 140, 149)` dark) with centred `vendor/missing-icon` text inside the figure box, cleanly legible and aligned directly above its `Missing icon node` label in both light and dark themes.

### 2. WebKit `dragleave` with `relatedTarget: null` (carried from Task 9)

Verified in Playwright WebKit against the real app:

- **Synthetic HTML5 drag sequence (`dragstart` → `dragenter`/`dragover` → `dragleave` with `relatedTarget: null` → `dragover` → `dragend`):**
  - `ghostAfterOver: true`
  - `ghostAfterNullLeave: false` (`DropGhost.tsx` checks `next instanceof Node && e.currentTarget.contains(next)`, so `relatedTarget === null` clears `useIconDrag.hover(null)` immediately)
  - `ghostAfterReover: true` (subsequent `dragover` restores the drop ghost smoothly)
  - `ghostAfterDragEnd: false`
- **Real mouse drag in WebKit** (LibraryPanel → canvas → back over LibraryPanel → release without dropping):
  - `visibleOverCanvas: true`
  - `visibleAfterLeavingToLibrary: false`
  - `visibleAfterMouseUp: false`
  - `nodesAfterAbortedDrag: 0`

No stuck drop ghost occurs in WebKit.

### 3. WebKit Vite `optimizeDeps.include` console noise check (carried from Task 12)

- Added `include: ["@lucasmarkes/hairline"]` under dev-only `optimizeDeps` in `vite.config.ts` so the dynamically imported Hairline package is explicitly pre-bundled at dev-server startup rather than relying solely on crawling `spike/perf.html`.
- Verified with `node_modules/.vite` cleared before startup: 5 concurrent cold-start WebKit contexts logged `0` console errors and `0` page errors (`Could not load @lucasmarkes/hairline` did not occur), and the full 3-browser E2E suite passed cleanly with zero errors.
