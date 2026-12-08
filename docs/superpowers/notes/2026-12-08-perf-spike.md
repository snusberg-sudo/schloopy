# Performance spike: 200 live figures (Task 6)

Date: 2026-12-08. Question: does Approach A (live Hairline DOM figures in one CSS-transformed viewport) hold 60 fps with 200 nodes, and which of the spec's fallbacks (§5.3) must the canvas use?

## Machine

- `sysctl -n machdep.cpu.brand_string`: Apple M4
- `system_profiler SPHardwareDataType`: Model Name: Mac mini (Mac16,10), Memory: 16 GB
- macOS 27.2.1; display 1920×1080 at 100 Hz, so the frame rate tops out at 100 fps.
- Playwright 1.65.2 browsers: Chromium (build 1255) and WebKit (build 2388).

This is a desktop, not the "mid-range laptop" the spec targets, and Playwright's WebKit is not Safari itself (same engine, different shell). To lean towards a laptop, every run used a 1440×900 viewport at `deviceScaleFactor: 2` (a Retina laptop's pixel load). Headroom matters more than the absolute numbers.

## Method

- Fixture: `e2e/fixtures/perf-200.schloopy.json` from `npx tsx scripts/make-perf-fixture.ts`. It has 200 nodes cycling through the 33 package icons, one every 3 tiles on a 15×14 grid so 2×2 footprints never touch, and every 10th node has `play: true` (20 nodes, 20 different icons). The script re-reads the file through `loadDiagram` and exits non-zero unless it is `ok`, has 200 nodes and 20 playing, and every icon is known.
- Page: `spike/perf.html` + `spike/perf.ts`. Each figure host is a 300×240 div (the 400×320 frame at calibration scale 0.75), placed with `worldToScreen` so the frame's bottom-centre sits on the footprint's near corner, appended in `compareDepth` order and mounted via `icon.mount(host, { interactive: false, … })` with `pointer-events: none`. Everything sits in one `#world` div with `transform: translate() scale()`. Plain drag pans, Alt+drag moves the figure under the pointer, the wheel zooms around the pointer. A meter shows fps over the last second.
- Toggles (query params): `pause=1`, `unmount=1` (outside the viewport plus one viewport of margin, the rule Task 9 plans), `snapshot=0.5` (below 0.5×, an `<img>` of the icon's rest-pose SVG, with computed paint inlined, built once per icon). These are the three fallbacks. A fourth toggle, `layers=world|hosts|both`, sets `will-change: transform` on the world div and/or each figure host. It is a compositing hint, not a fallback (see below).
- Pause: Hairline has no pause API, and `play: false` does not stop Phosphor and Slow, which animate on their own. The spike pauses by holding the package's shared `requestAnimationFrame` loop. The page wraps the global `requestAnimationFrame`, so every call through it is figure work, while the page's own loops use the native function. Held callbacks run on release, and the package clamps the frame delta to 50 ms, so figures resume without a jump.
- Measuring: `spike/measure.ts` (Playwright, **headed** unless `--headless`). One warm-up pass, then a fresh page per fallback combination. The page records every native rAF interval between `__perf.start()` and `stop()`. Scenarios:
  - idle @1×: 5 s, no input.
  - pan @1×: 5 s mouse drag on a 250 px circle.
  - drag @1×: 5 s Alt+drag of the figure nearest the centre.
  - zoom 0.25→3×: `page.mouse.wheel(0, -10)` repeatedly at the centre until the zoom reaches 3×.
  - idle and pan @fit (zoom ≈ 0.25, all 200 figures in view).

  "Input delay" is `performance.now() − event.timeStamp` in the pointermove and wheel handlers.
- Pass bar: pan and zoom average ≥ 55 fps.

## Results

### Chromium, headed, no layer hint

| Fallbacks | Scenario | Mean fps | p95 frame (ms) | Max frame (ms) | Frames > 33 ms | Duration (s) | Input events | p95 input delay (ms) |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| none | idle @1× | 100.0 | 10.9 | 11.0 | 0 | 5.0 | 0 | – |
| none | pan @1× | 100.0 | 11.0 | 11.1 | 0 | 5.0 | 251 | 8.2 |
| none | drag @1× | 100.0 | 10.1 | 11.1 | 0 | 5.0 | 251 | 7.5 |
| none | zoom 0.25→3× | 100.0 | 10.5 | 11.0 | 0 | 8.8 | 249 | 30.4 |
| none | idle @fit (all 200 in view) | 100.0 | 10.1 | 11.0 | 0 | 5.0 | 0 | – |
| none | pan @fit (all 200 in view) | 100.0 | 10.1 | 11.0 | 0 | 5.0 | 211 | 9.3 |
| pause | idle @1× | 100.0 | 10.1 | 11.0 | 0 | 5.0 | 0 | – |
| pause | pan @1× | 100.0 | 10.6 | 11.1 | 0 | 5.0 | 251 | 8.4 |
| pause | drag @1× | 100.0 | 10.1 | 11.1 | 0 | 5.0 | 251 | 8.2 |
| pause | zoom 0.25→3× | 100.0 | 10.7 | 11.0 | 0 | 7.3 | 249 | 20.8 |
| pause | idle @fit (all 200 in view) | 98.0 | 10.6 | 50.9 | 1 | 5.0 | 0 | – |
| pause | pan @fit (all 200 in view) | 100.0 | 10.2 | 11.0 | 0 | 5.0 | 250 | 8.9 |
| pause+unmount | idle @1× | 100.0 | 10.5 | 11.0 | 0 | 5.0 | 0 | – |
| pause+unmount | pan @1× | 100.0 | 10.1 | 11.0 | 0 | 5.0 | 249 | 9.1 |
| pause+unmount | drag @1× | 100.0 | 11.0 | 11.1 | 0 | 5.0 | 251 | 9.0 |
| pause+unmount | zoom 0.25→3× | 100.0 | 10.8 | 11.1 | 0 | 7.4 | 249 | 21.0 |
| pause+unmount | idle @fit (all 200 in view) | 100.0 | 10.1 | 11.1 | 0 | 5.0 | 0 | – |
| pause+unmount | pan @fit (all 200 in view) | 100.0 | 10.1 | 11.0 | 0 | 5.0 | 250 | 6.6 |
| all | idle @1× | 100.0 | 10.1 | 11.0 | 0 | 5.0 | 0 | – |
| all | pan @1× | 100.0 | 10.1 | 11.0 | 0 | 5.0 | 251 | 9.5 |
| all | drag @1× | 100.0 | 10.1 | 11.0 | 0 | 5.0 | 250 | 9.5 |
| all | zoom 0.25→3× | 98.7 | 10.7 | 110.0 | 1 | 7.4 | 249 | 20.7 |
| all | idle @fit (all 200 in view) | 100.0 | 10.9 | 11.1 | 0 | 5.0 | 0 | – |
| all | pan @fit (all 200 in view) | 100.0 | 10.7 | 11.0 | 0 | 5.0 | 262 | 10.6 |

Chromium holds the display's 100 fps in every scenario with no fallbacks. The first cold run, without a warm-up pass, had one 549 ms hitch at the start of the first pan (pan @1× averaged 83.9 fps). Its zoom sweep also took 42 s instead of about 8 s because wheel events were acknowledged slowly. Neither happened again after a warm-up pass, so they are start-up costs.

### WebKit, headed, no layer hint

| Fallbacks | Scenario | Mean fps | p95 frame (ms) | Max frame (ms) | Frames > 33 ms | Duration (s) | Input events | p95 input delay (ms) |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| none | idle @1× | 72.8 | 20.0 | 21.0 | 0 | 5.0 | 0 | – |
| none | pan @1× | 33.9 | 33.0 | 35.0 | 6 | 5.0 | 169 | 18.0 |
| none | drag @1× | 60.4 | 22.0 | 24.0 | 0 | 5.0 | 300 | 12.0 |
| none | zoom 0.25→3× | 24.0 | 92.0 | 98.0 | 205 | 17.0 | 125 | 81.0 |
| none | idle @fit (all 200 in view) | 11.7 | 88.0 | 90.0 | 59 | 5.0 | 0 | – |
| none | pan @fit (all 200 in view) | 12.7 | 102.0 | 103.0 | 65 | 5.1 | 64 | 86.0 |
| pause | idle @1× | 72.8 | 20.0 | 22.0 | 0 | 5.0 | 0 | – |
| pause | pan @1× | 37.6 | 29.0 | 30.0 | 0 | 5.0 | 187 | 13.0 |
| pause | drag @1× | 100.0 | 11.0 | 11.0 | 0 | 5.0 | 498 | 1.0 |
| pause | zoom 0.25→3× | 47.8 | 82.0 | 92.0 | 61 | 6.7 | 125 | 5.0 |
| pause | idle @fit (all 200 in view) | 11.8 | 90.0 | 91.0 | 60 | 5.1 | 0 | – |
| pause | pan @fit (all 200 in view) | 14.5 | 91.0 | 92.0 | 73 | 5.1 | 73 | 76.0 |
| pause+unmount | idle @1× | 75.5 | 23.0 | 25.0 | 0 | 5.0 | 0 | – |
| pause+unmount | pan @1× | 37.1 | 31.0 | 32.0 | 0 | 5.0 | 184 | 15.0 |
| pause+unmount | drag @1× | 99.8 | 11.0 | 21.0 | 0 | 5.0 | 498 | 1.0 |
| pause+unmount | zoom 0.25→3× | 47.1 | 83.0 | 94.0 | 62 | 6.7 | 125 | 49.0 |
| pause+unmount | idle @fit (all 200 in view) | 12.2 | 88.0 | 91.0 | 62 | 5.1 | 0 | – |
| pause+unmount | pan @fit (all 200 in view) | 14.2 | 93.0 | 94.0 | 70 | 5.1 | 71 | 77.0 |
| all | idle @1× | 74.9 | 23.0 | 25.0 | 0 | 5.0 | 0 | – |
| all | pan @1× | 37.2 | 30.0 | 31.0 | 0 | 5.0 | 186 | 15.0 |
| all | drag @1× | 99.4 | 11.0 | 20.0 | 0 | 5.0 | 487 | 3.0 |
| all | zoom 0.25→3× | 69.1 | 46.0 | 194.0 | 25 | 4.3 | 125 | 10.0 |
| all | idle @fit (all 200 in view) | 100.0 | 11.0 | 12.0 | 0 | 5.0 | 0 | – |
| all | pan @fit (all 200 in view) | 87.2 | 17.0 | 25.0 | 0 | 5.0 | 426 | 4.0 |

WebKit fails. With all three fallbacks on, pan @1× is still 37 fps. With pause on, no figure animates during the pan, so the cost is the pan itself. Moving the un-composited `#world` makes WebKit repaint every SVG under the viewport on every frame. Idle @fit, with no input at all, runs at 12 fps: the animated figures (20 playing, plus Phosphor and Slow) dirty tiles everywhere, and each dirty tile repaints every figure in it. Only the snapshot fallback rescues the @fit rows, because it removes the live SVG.

### WebKit, headed, `layers=world` (`will-change: transform` on the world div only)

| Fallbacks | Scenario | Mean fps | p95 frame (ms) | Max frame (ms) | Frames > 33 ms | Duration (s) | Input events | p95 input delay (ms) |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| none | idle @1× | 21.0 | 57.0 | 58.0 | 101 | 5.0 | 0 | – |
| none | pan @1× | 27.6 | 61.0 | 68.0 | 70 | 5.0 | 138 | 44.0 |
| none | drag @1× | 19.7 | 59.0 | 60.0 | 100 | 5.1 | 99 | 48.0 |
| none | zoom 0.25→3× | 14.8 | 132.0 | 153.0 | 271 | 29.5 | 125 | 126.0 |
| none | idle @fit (all 200 in view) | 7.9 | 136.0 | 136.0 | 40 | 5.1 | 0 | – |
| none | pan @fit (all 200 in view) | 8.4 | 158.0 | 160.0 | 43 | 5.1 | 42 | 139.0 |
| pause | idle @1× | 21.1 | 57.0 | 58.0 | 100 | 5.0 | 0 | – |
| pause | pan @1× | 96.9 | 17.0 | 47.0 | 1 | 5.0 | 250 | 5.0 |
| pause | drag @1× | 60.8 | 19.0 | 46.0 | 1 | 5.0 | 305 | 9.0 |
| pause | zoom 0.25→3× | 72.6 | 12.0 | 135.0 | 9 | 3.5 | 125 | 1.0 |
| pause | idle @fit (all 200 in view) | 8.1 | 136.0 | 137.0 | 41 | 5.1 | 0 | – |
| pause | pan @fit (all 200 in view) | 62.5 | 21.0 | 138.0 | 16 | 5.1 | 169 | 109.0 |

This is worse. Panning becomes cheap once figures are paused, but any animating figure now invalidates one huge layer.

### WebKit, headed, `layers=hosts` (`will-change: transform` on each figure host)

| Fallbacks | Scenario | Mean fps | p95 frame (ms) | Max frame (ms) | Frames > 33 ms | Duration (s) | Input events | p95 input delay (ms) |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| none | idle @1× | 99.4 | 11.0 | 14.0 | 0 | 5.0 | 0 | – |
| none | pan @1× | 96.0 | 17.0 | 20.0 | 0 | 5.0 | 260 | 6.0 |
| none | drag @1× | 98.8 | 11.0 | 15.0 | 0 | 5.0 | 467 | 5.0 |
| none | zoom 0.25→3× | 71.1 | 24.0 | 30.0 | 0 | 5.2 | 125 | 17.0 |
| none | idle @fit (all 200 in view) | 56.7 | 23.0 | 26.0 | 0 | 5.0 | 0 | – |
| none | pan @fit (all 200 in view) | 52.0 | 27.0 | 31.0 | 0 | 5.0 | 219 | 12.0 |
| pause | idle @1× | 99.4 | 11.0 | 14.0 | 0 | 5.0 | 0 | – |
| pause | pan @1× | 100.0 | 17.0 | 18.0 | 0 | 5.0 | 252 | 5.0 |
| pause | drag @1× | 100.0 | 12.0 | 14.0 | 0 | 5.0 | 383 | 6.0 |
| pause | zoom 0.25→3× | 99.5 | 12.0 | 19.0 | 0 | 2.6 | 125 | 1.0 |
| pause | idle @fit (all 200 in view) | 58.0 | 22.0 | 28.0 | 0 | 5.0 | 0 | – |
| pause | pan @fit (all 200 in view) | 100.2 | 18.0 | 20.0 | 0 | 5.0 | 252 | 5.0 |
| pause+unmount | idle @1× | 99.8 | 12.0 | 12.0 | 0 | 5.0 | 0 | – |
| pause+unmount | pan @1× | 100.0 | 17.0 | 18.0 | 0 | 5.0 | 252 | 5.0 |
| pause+unmount | drag @1× | 100.0 | 12.0 | 15.0 | 0 | 5.0 | 376 | 6.0 |
| pause+unmount | zoom 0.25→3× | 98.8 | 12.0 | 20.0 | 0 | 2.5 | 125 | 1.0 |
| pause+unmount | idle @fit (all 200 in view) | 58.7 | 21.0 | 25.0 | 0 | 5.0 | 0 | – |
| pause+unmount | pan @fit (all 200 in view) | 100.2 | 17.0 | 21.0 | 0 | 5.0 | 251 | 5.0 |
| all | idle @1× | 99.8 | 11.0 | 12.0 | 0 | 5.0 | 0 | – |
| all | pan @1× | 100.0 | 17.0 | 18.0 | 0 | 5.0 | 251 | 5.0 |
| all | drag @1× | 100.0 | 13.0 | 15.0 | 0 | 5.0 | 376 | 6.0 |
| all | zoom 0.25→3× | 91.4 | 12.0 | 233.0 | 1 | 2.7 | 125 | 1.0 |
| all | idle @fit (all 200 in view) | 100.0 | 12.0 | 13.0 | 0 | 5.0 | 0 | – |
| all | pan @fit (all 200 in view) | 100.0 | 12.0 | 14.0 | 0 | 5.0 | 393 | 5.0 |

One compositing layer per figure fixes WebKit. Each animating figure repaints only its own layer, and pan and zoom only move or scale layers. With no fallbacks, pan @1× runs at 96 fps, drag at 99 and zoom at 71, but pan @fit is 52, below the bar. Adding pause brings every pan, drag and zoom row to ≥ 99 fps. Idle @fit, with live animation and no input, runs at about 57 fps, and only the snapshot fallback lifts it to 100. Unmount adds nothing here: at 1× with one viewport of margin it still keeps 194 of 200 figures mounted, and the package already stops off-screen figures.

### Chromium, headed, `layers=hosts`

| Fallbacks | Scenario | Mean fps | p95 frame (ms) | Max frame (ms) | Frames > 33 ms | Duration (s) | Input events | p95 input delay (ms) |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| none | idle @1× | 100.0 | 10.2 | 12.0 | 0 | 5.0 | 0 | – |
| none | pan @1× | 100.0 | 10.6 | 12.0 | 0 | 5.0 | 250 | 6.5 |
| none | drag @1× | 100.0 | 10.8 | 12.0 | 0 | 5.0 | 249 | 6.2 |
| none | zoom 0.25→3× | 100.0 | 11.4 | 12.0 | 0 | 9.5 | 249 | 29.1 |
| none | idle @fit (all 200 in view) | 100.0 | 10.1 | 12.0 | 0 | 5.0 | 0 | – |
| none | pan @fit (all 200 in view) | 100.0 | 11.5 | 12.1 | 0 | 5.0 | 237 | 10.3 |
| pause | idle @1× | 100.0 | 10.4 | 12.0 | 0 | 5.0 | 0 | – |
| pause | pan @1× | 100.0 | 11.6 | 12.1 | 0 | 5.0 | 250 | 7.5 |
| pause | drag @1× | 100.0 | 11.9 | 12.1 | 0 | 5.0 | 250 | 7.3 |
| pause | zoom 0.25→3× | 100.0 | 11.8 | 12.1 | 0 | 7.5 | 249 | 20.8 |
| pause | idle @fit (all 200 in view) | 100.0 | 10.1 | 12.1 | 0 | 5.0 | 0 | – |
| pause | pan @fit (all 200 in view) | 100.0 | 10.7 | 12.0 | 0 | 5.0 | 250 | 7.6 |
| pause+unmount | idle @1× | 100.0 | 10.1 | 11.9 | 0 | 5.0 | 0 | – |
| pause+unmount | pan @1× | 100.0 | 11.1 | 12.0 | 0 | 5.0 | 247 | 8.8 |
| pause+unmount | drag @1× | 100.0 | 11.5 | 12.0 | 0 | 5.0 | 250 | 7.7 |
| pause+unmount | zoom 0.25→3× | 100.0 | 11.7 | 12.1 | 0 | 7.5 | 249 | 20.4 |
| pause+unmount | idle @fit (all 200 in view) | 100.0 | 10.1 | 12.0 | 0 | 5.0 | 0 | – |
| pause+unmount | pan @fit (all 200 in view) | 100.0 | 11.0 | 12.0 | 0 | 5.0 | 250 | 5.9 |
| all | idle @1× | 100.0 | 10.5 | 12.0 | 0 | 5.0 | 0 | – |
| all | pan @1× | 100.0 | 11.2 | 12.0 | 0 | 5.0 | 248 | 8.6 |
| all | drag @1× | 100.0 | 11.6 | 12.0 | 0 | 5.0 | 250 | 8.0 |
| all | zoom 0.25→3× | 98.4 | 11.6 | 129.9 | 1 | 7.6 | 249 | 20.3 |
| all | idle @fit (all 200 in view) | 100.0 | 11.8 | 12.0 | 0 | 5.0 | 0 | – |
| all | pan @fit (all 200 in view) | 100.0 | 11.9 | 12.1 | 0 | 5.0 | 250 | 9.7 |

The hint costs Chromium no speed, but it costs sharpness. After a wheel zoom from 0.25× to 3×, layered figures look visibly softer than un-layered ones, because Chromium does not re-raster a `will-change: transform` layer at the new scale. WebKit re-rasters and stays sharp. Screenshots compared at 3× with `pause=1`: Chromium is soft with `layers=hosts` and sharp without; WebKit is sharp both ways.

### Chromium, headless (for reference; not the decision)

| Fallbacks | Scenario | Mean fps | p95 frame (ms) | Max frame (ms) | Frames > 33 ms | Duration (s) | Input events | p95 input delay (ms) |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| none | idle @1× | 60.0 | 16.8 | 16.8 | 0 | 5.0 | 0 | – |
| none | pan @1× | 59.8 | 16.7 | 33.4 | 1 | 5.0 | 282 | 14.5 |
| none | drag @1× | 60.0 | 16.7 | 16.8 | 0 | 5.0 | 222 | 17.3 |
| none | zoom 0.25→3× | 60.0 | 16.8 | 16.8 | 0 | 11.0 | 249 | 40.6 |
| none | idle @fit (all 200 in view) | 60.0 | 16.7 | 16.8 | 0 | 5.0 | 0 | – |
| none | pan @fit (all 200 in view) | 60.0 | 16.7 | 16.8 | 0 | 5.0 | 213 | 16.8 |
| pause | idle @1× | 60.0 | 16.7 | 16.8 | 0 | 5.0 | 0 | – |
| pause | pan @1× | 59.8 | 16.8 | 33.3 | 1 | 5.0 | 299 | 5.7 |
| pause | drag @1× | 60.0 | 16.7 | 16.8 | 0 | 5.0 | 212 | 17.4 |
| pause | zoom 0.25→3× | 60.0 | 16.8 | 16.8 | 0 | 8.4 | 249 | 24.9 |
| pause | idle @fit (all 200 in view) | 60.0 | 16.7 | 16.8 | 0 | 5.0 | 0 | – |
| pause | pan @fit (all 200 in view) | 60.0 | 16.8 | 16.8 | 0 | 5.0 | 300 | 6.5 |
| pause+unmount | idle @1× | 60.0 | 16.7 | 16.8 | 0 | 5.0 | 0 | – |
| pause+unmount | pan @1× | 60.0 | 16.8 | 16.8 | 0 | 5.0 | 295 | 6.8 |
| pause+unmount | drag @1× | 60.0 | 16.8 | 16.8 | 0 | 5.0 | 210 | 17.9 |
| pause+unmount | zoom 0.25→3× | 60.0 | 16.7 | 16.8 | 0 | 8.4 | 249 | 24.4 |
| pause+unmount | idle @fit (all 200 in view) | 60.0 | 16.7 | 16.8 | 0 | 5.0 | 0 | – |
| pause+unmount | pan @fit (all 200 in view) | 60.0 | 16.8 | 16.8 | 0 | 5.0 | 262 | 17.7 |
| all | idle @1× | 60.0 | 16.7 | 16.8 | 0 | 5.0 | 0 | – |
| all | pan @1× | 60.0 | 16.7 | 16.8 | 0 | 5.0 | 296 | 7.1 |
| all | drag @1× | 60.0 | 16.8 | 16.8 | 0 | 5.0 | 226 | 17.9 |
| all | zoom 0.25→3× | 59.5 | 16.7 | 83.3 | 1 | 8.4 | 249 | 24.2 |
| all | idle @fit (all 200 in view) | 60.0 | 16.7 | 16.8 | 0 | 5.0 | 0 | – |
| all | pan @fit (all 200 in view) | 60.0 | 16.8 | 16.8 | 0 | 5.0 | 300 | 7.9 |

Headless Chromium runs on a fixed 60 Hz frame clock, so it reads 60 fps everywhere. It says nothing about the GPU or the display and is not used for the decision.

## Offscreen check

`spike/measure.ts --offscreen` counts the figure loop's rAF callbacks per second over 3 s, with no fallbacks:

| Browser | Layers | All 200 in view (fit) | All panned out of view | Back at 1× |
| --- | --- | --- | --- | --- |
| Chromium @2x | none | 100/s | **0/s** | 100/s |
| Chromium @2x | hosts | 100/s | **0/s** | 100/s |
| WebKit @2x | none | 13/s | **0/s** | 81/s |
| WebKit @2x | hosts | 61/s | **0/s** | 99/s |

The package's IntersectionObserver (`rootMargin: 80px`) still sees figures leave the view inside the scaled, translated container. With every figure out of view, Hairline schedules no rAF work at all, and it resumes when figures come back. The in-view rate is the shared loop's frame rate, so it also shows how far WebKit falls behind without layers.

## Decision

`PERF_POLICY = { pauseDuringInteraction: true, unmountOffscreen: false, snapshotBelowZoom: null }`, **on condition that each figure host gets its own compositing layer** (`will-change: transform`).

Reasoning: in WebKit even all three fallbacks leave pan at 37 fps. With per-host layers, pause alone lifts every pan, drag and zoom row to ≥ 99 fps in both browsers, so unmount and snapshot are not needed for the bar. Chromium needs neither the fallbacks nor the hint.

The per-host layer is not one of the spec's three fallbacks. Without it, the brief's stop condition is met (all three on, WebKit pan below 55). This needs a controller/user decision. Approach A does not need reopening.

Notes for Task 9 (canvas):
- Pause must stop the whole figure loop, not just set `play: false`: Phosphor and Slow animate without `play`. The plan's `play: node.play && !interacting` will not pause them.
- `will-change: transform` on hosts softens Chromium's figures after a zoom. Either apply it only in WebKit, or drop and re-add it when a zoom gesture ends so Chromium re-rasters.
- Idle at fit zoom in WebKit sits near 57 fps with all 200 figures live. `snapshotBelowZoom: 0.5` would lift it to 100 if that matters later. It is not needed for the pan/zoom bar.
- Snapshot `<img>`s draw strokes thinner than live figures, because `vector-effect: non-scaling-stroke` does not apply inside an image.

## Decisions

Controller rulings, 2026-12-08:

- **(a) Approach A is kept.** It is reopened only if all the fallbacks fail, and with the per-figure layer it clears the bar.
- **(b) `layerPerFigure: true`.** It is in `PERF_POLICY`, and the canvas gives every figure host `will-change: transform`.
- **(c) Chromium softness.** About 150 ms after the last wheel or pinch event of a zoom gesture, the canvas drops `will-change` from the figure hosts and restores it on the next frame, so the layers re-raster at the new scale. This happens in every engine, with no browser sniffing. *Superseded by (f): measured, it does not sharpen Chromium, and it was removed.*
- **(d) Pause.** The canvas pauses figures by holding the shared figure rAF loop, as the spike does, not through `play`, because Phosphor and Slow animate without `play`. The canvas's own loops use the native `requestAnimationFrame`.
- **(e) Idle at fit zoom.** WebKit's idle @fit rate of about 57 fps is accepted, because the bar is set on pan and zoom. `snapshotBelowZoom` stays `null`.
- **(f) Zoom and the layer hint (Task 8), measured.** All runs: same machine, 1440×900 at `deviceScaleFactor: 2`, headed, `perf-200`, pause on.

  *The one-frame refresh from (c), measured and removed.* `spike/zoom-settle.ts` (first version) zoomed the real app 1× → 2.59× over the Terrain figure. In WebKit the refresh made the settle frame 55–56 ms (11–12 ms without it, 5 runs each). In Chromium it bought nothing. The crop sharpness (mean absolute Laplacian of a 778×622 crop; higher is sharper) was 2.790 with the hint, with or without the refresh, and also with `translateZ(0)` instead. Dropping the hint by hand for 0 ms to 1 s and restoring it gave 2.790 every time. Only no hint gave 3.784. Chromium draws any composited host under the scaled world soft, so the cause is not a stale raster. WebKit was sharp in every variant (3.877). **Ruling: the refresh is removed, and (c) no longer applies.**

  *Ruling: the hint is gated by zoom, with the same rule in every engine.* `PERF_POLICY.layerMaxZoom`: figure hosts get `will-change: transform` only while `view.zoom <= layerMaxZoom`. NodeLayer toggles it only when the zoom crosses that value.

  WebKit without the hint, from `spike/measure.ts --combos pause --layers none --zooms …` (perf.html; mean fps, with the max frame in ms in brackets):

  | Zoom | Pan | Drag | Idle |
  | --- | --- | --- | --- |
  | 1.1× | 39.6 (29) | 100 (15) | 76.1 (40) |
  | 1.2× | 43.7 (25) | 99.9 (17) | 89.9 (21) |
  | 1.3× | 49.0 (25) | 100 (11) | 99.8 (20) |
  | 1.4× | 53.0 (25) | 85.0 (143) | 100 (16) |
  | 1.45× | 49.5 / 52.4 (29 / 22) | 100 (13) | 100 (15–18) |
  | 1.5× | 59.4 / 60.4 / 60.9 / 56.4 (21–38) | 100 (11–13) | 100 (13–17)¹ |
  | 1.6× | 71.1 / 73.1 (30 / 19) | 100 (11–13) | 99.8 (16–19) |
  | 2× | 98.4 (26) | 100 (13) | 100 (13) |
  | 3× | 100 (23) | 100 (12) | 100 (12) |

  ¹ One of the four 1.5× idle runs read 9.3 fps (max 222 ms), right after the 1.4× drag hitch; the other three read 100. I treat it as an outlier.

  Pan at 1× (the first threshold) fails everywhere from 1.1× to 1.45×. Pan rises with zoom, because fewer figures are in view, and passes from 1.5× on. **Decision: `layerMaxZoom = 1.5`**, the lowest value at which every zoom above it pans at ≥ 55 fps. The margin at 1.5× is thin (56.4–60.9). **So Chromium figures are soft between 1× and 1.5×**, where the hint is on. Above 1.5× they are sharp. Chromium crop at 2.59×, as built: 3.784, the same as the no-hint reference (2.790 with the hint forced on). WebKit: 3.877 either way.

  Crossing the threshold during a wheel zoom, in WebKit (`spike/zoom-settle.ts`; the longest native frame in a 6-notch burst plus 400 ms; 5 runs):

  | Burst | layerMaxZoom 1 | layerMaxZoom 1.5 |
  | --- | --- | --- |
  | zooming in, crossing (200 layers dropped) | 38–40 ms | 29–30 ms |
  | zooming out, crossing (200 layers created) | 50–53 ms | 42–44 ms |
  | same bursts above the threshold, no crossing | 12–19 ms | 13–19 ms |

  A crossing costs one frame of 30–44 ms in WebKit, once per crossing, and it falls inside a wheel burst while figures are held.
