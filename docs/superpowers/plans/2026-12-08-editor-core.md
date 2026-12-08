# Schloopy Editor Core Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A working browser isometric diagram editor (grid, Hairline package figures, connectors, zones, text, Edit/View modes, undo, several local diagrams, My icons, JSON files, PNG/SVG export).

**Architecture:** Pure TypeScript `src/core/` (geometry, model, commands, history, routing, schema) with no DOM; a Zustand store wraps it; React renders one CSS-transformed viewport holding SVG layers (grid, zones, connectors) and positioned `<div>` hosts for live Hairline figures. Icons of every source implement one `IconDefinition` contract. Persistence is IndexedDB plus JSON files.

**Tech Stack:** pnpm, Vite, React 18, TypeScript (strict), Zustand, zod, idb, nanoid, Radix primitives, `@lucasmarkes/hairline@0.5.1`, Vitest + jsdom + fake-indexeddb, Playwright.

**Spec:** `docs/superpowers/specs/2026-12-08-isometric-diagram-editor-design.md`

**Companion plan:** `docs/superpowers/plans/2026-12-08-hairline-figure-library.md` (our own figures, kernel adapter, calibration page, gallery). It can start once Task 5 here is merged.

## Global Constraints

- TypeScript `strict: true`; React ≥ 18; Node ≥ 20; pnpm.
- `@lucasmarkes/hairline` pinned to exactly `0.5.1`. Only MIT-compatible dependencies.
- Projection is Hairline's default camera, 2:1: `sx = (x − y)·TILE_W/2`, `sy = (x + y)·TILE_H/2`, with `TILE_W = 128`, `TILE_H = 64` (screen px at zoom 1). +x runs down-right, +y down-left.
- Zoom range `0.25`–`3`, zooming around the cursor.
- Default icon footprint 2×2 tiles. Nodes may not overlap footprints.
- Depth order: ascending near-corner `(x + w) + (y + h)`, then `x`.
- History cap `200`. Undo covers diagram-model changes only (not pan, zoom, selection or mode).
- Autosave debounce `500` ms. File name `<title-slug>.schloopy.json`. `schemaVersion: 1`.
- Hairline's three brand marks are never shipped (they are not in the package's exports; do not add them).
- Figures are never rasterised at zoom ≥ 0.5. `prefers-reduced-motion` is honoured.
- The ground colour token and `--hairline-plate` are the same value in each theme.
- `src/core/**` must not import React or touch the DOM.
- No backend, accounts or network calls besides loading the app.
- Keep `THIRD_PARTY_NOTICES.md` with Hairline's MIT notice (© 2026 Lucas Marques).

## Review Focus

1. **Keyboard shortcuts while typing.** Pressing Delete, Backspace, arrows or Cmd+A inside a label/description field edits the text and never deletes, moves or selects nodes. → test in Task 11.
2. **IndexedDB unavailable or full** (private browsing, quota). The app still opens and edits in memory, and shows a persistent banner: "This browser isn't saving your diagrams. Use Save to keep a file." → test in Task 15.
3. **Same diagram open in two tabs.** When another tab saves the diagram you have open, this tab shows "This diagram was changed in another tab" with a Reload action, and does not autosave over it until reloaded. → test in Task 15.
4. **Hostile or oversized SVG import.** An SVG with `<script>` or event handlers never executes (rendered through `<img>`), and files over 1 MB or not an `<svg>` root are refused with a message. → test in Task 17.
5. **Hand-edited or old diagram files with broken references.** Connectors pointing at missing nodes are dropped with a visible warning count; duplicate ids are rejected with an error; unknown `iconId`s are kept and rendered as a placeholder. → test in Task 2.

---

### Task 1: Project scaffold

**Files:**
- Create: `package.json`, `pnpm-lock.yaml`, `vite.config.ts`, `tsconfig.json`, `index.html`, `src/main.tsx`, `src/App.tsx`, `src/styles/tokens.css`, `vitest.config.ts`, `playwright.config.ts`, `e2e/smoke.spec.ts`, `src/core/__tests__/smoke.test.ts`, `THIRD_PARTY_NOTICES.md`, `.gitignore`

**Interfaces:**
- Produces: scripts `pnpm dev`, `pnpm test` (Vitest, jsdom), `pnpm e2e` (Playwright, Chromium + WebKit + Firefox against `pnpm dev` on port 5173), `pnpm typecheck`, `pnpm build`. CSS tokens in `tokens.css`: `--ground`, `--ink`, `--muted`, `--line`, `--accent`, and `--hairline-plate: var(--ground)`, for `:root[data-theme="light"]` and `[data-theme="dark"]` (light ground `#ffffff`, dark ground `#08090a`, matching Hairline's bench).

- [ ] **Step 1:** Scaffold with `pnpm create vite . --template react-ts`, then add the dependencies from Tech Stack (`@lucasmarkes/hairline@0.5.1` exact) and dev dependencies (vitest, jsdom, @testing-library/react, fake-indexeddb, @playwright/test).
- [ ] **Step 2: Write failing tests:** `smoke.test.ts` asserts `1 + 1 === 2` (proves the runner); `e2e/smoke.spec.ts` opens `/` and expects the page title `Schloopy`.
- [ ] **Step 3:** Run `pnpm test && pnpm e2e`. Expected: e2e FAILS on the title.
- [ ] **Step 4:** Set `<title>Schloopy</title>`, render an empty `App` with `data-theme` on `<html>` from `prefers-color-scheme`, add tokens and `THIRD_PARTY_NOTICES.md`.
- [ ] **Step 5:** Run `pnpm typecheck && pnpm test && pnpm e2e`. Expected: all PASS.
- [ ] **Step 6:** Commit `chore: scaffold Vite React TS app with test runners`.

### Task 2: Core geometry, model and schema

**Files:**
- Create: `src/core/geometry.ts`, `src/core/model.ts`, `src/core/schema.ts`
- Test: `src/core/__tests__/geometry.test.ts`, `src/core/__tests__/schema.test.ts`

**Interfaces:**
- Produces (`geometry.ts`):
  - `TILE_W = 128`, `TILE_H = 64`
  - `type Tile = { x: number; y: number }` (world units; integers for tiles)
  - `type ScreenPoint = { sx: number; sy: number }`
  - `type Size = { w: number; h: number }`, `type Footprint = { tile: Tile; size: Size }`
  - `worldToScreen(w: Tile): ScreenPoint`, `screenToWorld(p: ScreenPoint): Tile` (fractional)
  - `snapToTile(w: Tile): Tile` (floor), `footprintCorners(f: Footprint): [ScreenPoint, ScreenPoint, ScreenPoint, ScreenPoint]` (top, right, bottom, left)
  - `footprintsOverlap(a: Footprint, b: Footprint): boolean`, `compareDepth(a: Footprint, b: Footprint): number`
- Produces (`model.ts`): the spec §8 types exactly: `Diagram`, `Node`, `Connector`, `Zone`, `TextLabel`, `UserIcon` (`{ id; name; svgDataUrl; footprint: Size; calibration: Calibration }`), `Calibration = { scale: number; dx: number; dy: number }`; `newId(): string` (nanoid); `createDiagram(title: string): Diagram` (empty, `schemaVersion: 1`, `settings: { theme: "auto", stillAll: false }`, `view: { panX: 0, panY: 0, zoom: 1 }`). New nodes default to `intensity: 0.5, play: false`.
- Produces (`schema.ts`): `DiagramSchema` (zod); `type LoadResult = { ok: true; diagram: Diagram; warnings: string[] } | { ok: false; error: string }`; `loadDiagram(raw: unknown): LoadResult` (runs `migrate`, validates, drops dangling connectors with a warning each, rejects duplicate ids); `migrate(raw: unknown): unknown` (identity for v1; throws on `schemaVersion` > 1).

- [ ] **Step 1: Write failing tests**
  - `worldToScreen({x:1,y:0})` → `{sx:64, sy:32}`; `{x:0,y:1}` → `{sx:-64, sy:32}`; `screenToWorld(worldToScreen(p))` ≈ `p` for 20 random points.
  - `snapToTile({x:2.7,y:-0.2})` → `{x:2,y:-1}`.
  - 2×2 at (0,0) overlaps 2×2 at (1,1); does not overlap 2×2 at (2,0).
  - `compareDepth`: (0,0) sorts before (1,1); equal sums tie-break on smaller `x` first.
  - Schema: a round trip `loadDiagram(JSON.parse(JSON.stringify(createDiagram("t"))))` is `ok` and deep-equal.
  - **Review Focus 5:** a connector whose `to.nodeId` is missing → `ok`, connector removed, `warnings.length === 1`; two nodes sharing an id → `ok: false`; a node with `iconId: "gone/x"` → kept unchanged; `schemaVersion: 2` → `ok: false` with error mentioning a newer version.
- [ ] **Step 2:** `pnpm test src/core` → FAIL (modules missing).
- [ ] **Step 3:** Implement the three files to the interfaces above.
- [ ] **Step 4:** `pnpm test src/core` → PASS.
- [ ] **Step 5:** Commit `feat(core): projection, diagram model and schema loader`.

### Task 3: Commands and history

**Files:**
- Create: `src/core/commands.ts`, `src/core/history.ts`
- Test: `src/core/__tests__/commands.test.ts`, `src/core/__tests__/history.test.ts`

**Interfaces:**
- Consumes: Task 2 types.
- Produces (`commands.ts`). All are pure; a refused command returns `null`; nothing mutates its input.
  - `type CommandCtx = { footprintOf(iconId: string): Size }`
  - `addNode(d, ctx, input: { iconId: string; tile: Tile; label?: string }): { diagram: Diagram; id: string } | null` (null on overlap)
  - `moveItems(d, ctx, ids: string[], delta: Tile): Diagram | null` (moves nodes, zones, texts; null if any node would overlap a node not being moved)
  - `deleteItems(d, ids: string[]): Diagram` (also removes connectors touching deleted nodes)
  - `duplicateItems(d, ctx, ids: string[]): { diagram: Diagram; ids: string[] }` (copies offset by (+2,+2); a node copy that would overlap goes to the nearest free tile, searched outwards in rings)
  - `updateItem(d, id: string, patch: Partial<Node> | Partial<Connector> | Partial<Zone> | Partial<TextLabel>): Diagram` (the patch cannot change `id`)
  - `addConnector(d, fromNodeId: string, toNodeId: string): { diagram: Diagram; id: string } | null` (null if same node or missing; defaults `style: "solid"`, `flow: "none"`, `waypoints: []`)
  - `addZone(d, from: Tile, to: Tile): { diagram; id }`, `addText(d, tile: Tile, text: string): { diagram; id }`, `setTitle(d, title: string): Diagram`, `setSettings(d, patch: Partial<Diagram["settings"]>): Diagram`, `embedUserIcon(d, icon: UserIcon): Diagram` (no-op if already embedded)
  - `nodeFootprint(n: Node, ctx): Footprint`
- Produces (`history.ts`): `HISTORY_LIMIT = 200`; `type History = { past: Diagram[]; present: Diagram; future: Diagram[] }`; `createHistory(d): History`; `commit(h, next: Diagram): History` (same reference → unchanged; clears `future`; drops the oldest past entries beyond 200); `undo(h): History`; `redo(h): History`; `canUndo(h)`, `canRedo(h)`.

- [ ] **Step 1: Write failing tests:** adding onto an occupied footprint returns `null`; deleting a node removes its two connectors; undo after that delete brings back the node and both connectors; moving two adjacent nodes together by (+1,0) succeeds; moving one into another returns `null`; duplicate places the copy at (+2,+2) or the nearest free tile; `addConnector(d, a, a)` is `null`; `commit` 201 times keeps `past.length === 200`; `redo` after a new commit is impossible; input diagrams stay unchanged (`Object.freeze` the fixtures deeply).
- [ ] **Step 2:** `pnpm test src/core` → FAIL.
- [ ] **Step 3:** Implement.
- [ ] **Step 4:** `pnpm test src/core` → PASS.
- [ ] **Step 5:** Commit `feat(core): editing commands and undo history`.

### Task 4: Connector routing

**Files:**
- Create: `src/core/routing.ts`
- Test: `src/core/__tests__/routing.test.ts`

**Interfaces:**
- Consumes: `Footprint`, `Tile`, `ScreenPoint`, `worldToScreen`.
- Produces: `routeConnector(from: Footprint, to: Footprint, waypoints: Tile[]): Tile[]`, which returns world points. The route is orthogonal in world space (each segment changes only x or only y). It goes from the source's centre-tile, through each waypoint's tile centre, to the target's centre-tile, taking an L at each leg (x first, then y). Then the first and last points are clipped to the **midpoint of the footprint side** the route leaves or enters through. Also `routeToPathD(points: Tile[], cornerRadius = 6): string`, an SVG path in screen space with rounded corners.

- [ ] **Step 1: Write failing tests:** two 2×2 nodes at (0,0) and (6,0) → a straight route from `{x:2,y:1}` to `{x:6,y:1}`; nodes at (0,0) and (6,6) → three points, every segment axis-aligned; one waypoint (3,8) → the route passes `{x:3.5,y:8.5}`; `routeToPathD` of a straight route contains one `M` and one `L` and no `Q`; a route with a corner contains a `Q`.
- [ ] **Step 2:** Run → FAIL. **Step 3:** Implement. **Step 4:** Run → PASS.
- [ ] **Step 5:** Commit `feat(core): grid-orthogonal connector routing`.

### Task 5: Icon contract, registry and Hairline package adapter

**Files:**
- Create: `src/icons/types.ts`, `src/icons/registry.ts`, `src/icons/adapters/hairlinePackage.ts`, `src/icons/packageManifest.ts`
- Test: `src/icons/__tests__/registry.test.ts`, `src/icons/__tests__/hairlinePackage.test.ts`

**Interfaces:**
- Produces (`types.ts`): spec §7.1 `IconDefinition`, `IconOptions`, `IconHandle`, verbatim, plus `onRead?: (text: string) => void` and `interactive: boolean` on `IconOptions`. `mount` is **synchronous**; an adapter that loads code lazily returns its handle at once, queues `update`s, and cancels cleanly if `destroy` runs before loading finishes.
- Produces (`registry.ts`): `registerIcons(defs: IconDefinition[]): void`, `unregisterIcon(id: string): void`, `getIcon(id: string): IconDefinition | undefined`, `allIcons(): IconDefinition[]`, `searchIcons(query: string): IconDefinition[]` (case-insensitive over `name` and `tags`; an empty query returns all, grouped by pack in the order hairline, schloopy, user), `footprintOf(iconId: string): Size` (2×2 for unknown ids), `subscribeIcons(cb: () => void): () => void`.
- Produces (`hairlinePackage.ts`): `hairlinePackageIcon(meta: { fn: string; name: string; tags: string[]; footprint?: Size; calibration?: Calibration }): IconDefinition`. The id is `hairline/<fn>`, `kind: "animated"`, and the default calibration is `{ scale: 0.75, dx: 0, dy: 0 }`. Mount runs `import("@lucasmarkes/hairline")`, calls `mod[fn](host, { intensity, play, theme, label, onRead })` (`Figure = { update, destroy }`), and passes options through `update`.
- Produces (`packageManifest.ts`): `PACKAGE_ICONS: IconDefinition[]` for all 33 exported functions: riffle terrain exploded phosphor slow turntable keyboard elevator phone laptop terminal cabinet branches vault lockers loupe padlock patch dish router sieve rail plug query drawer basket plot hub relay settle format rebuild stack. Display names are title case, with search tags from their docs (e.g. router: `network, wifi, gateway`; cabinet: `server, rack, blade`; vault: `security, secrets, safe`).

- [ ] **Step 1: Write failing tests:** search `"rack"` finds `hairline/cabinet`; search is case-insensitive; `footprintOf("nope")` → `{w:2,h:2}`. For the adapter, use `vi.mock("@lucasmarkes/hairline")` with a spy figure function: mount and then flush → the spy is called with `(host, {intensity:0.5, play:false, theme:"light", label:"Router", onRead})`; `update({play:true})` before the load resolves is forwarded after it; `destroy()` before the load resolves means the figure function is never called.
- [ ] **Step 2:** Run → FAIL. **Step 3:** Implement. **Step 4:** Run → PASS.
- [ ] **Step 5:** Commit `feat(icons): icon contract, registry and Hairline package adapter`.

### Task 6: Performance spike (decides the fallbacks)

**Files:**
- Create: `spike/perf.html`, `spike/perf.ts`, `scripts/make-perf-fixture.ts`, `e2e/fixtures/perf-200.schloopy.json`, `src/canvas/perfPolicy.ts`, `docs/superpowers/notes/2026-12-08-perf-spike.md`
- Modify: `vite.config.ts` (add `spike/perf.html` as a dev-only input)

**Interfaces:**
- Consumes: `PACKAGE_ICONS`, `worldToScreen`, `createDiagram`, `addNode`.
- Produces (`perfPolicy.ts`): `export const PERF_POLICY = { pauseDuringInteraction: boolean; unmountOffscreen: boolean; snapshotBelowZoom: number | null }`. Its values are the spike's outcome.

- [ ] **Step 1:** `make-perf-fixture.ts` writes a valid diagram: 200 nodes cycling through the 33 package icons on a free 2×2 grid, 20 of them with `play: true`. Verify it with `loadDiagram` (exit non-zero if not `ok`).
- [ ] **Step 2:** `spike/perf.ts` mounts the fixture's figures in one container with `transform: translate() scale()`, adds wheel zoom and drag pan, and shows a live FPS counter (rAF intervals averaged over 1 s).
- [ ] **Step 3:** Measure in Chrome and Safari on the target laptop: idle; continuous pan for 5 s; zoom sweep 0.25→3; all at 1×. Also check that the package's IntersectionObserver still pauses figures panned out of view inside the scaled container (log rAF callbacks with all figures offscreen).
- [ ] **Step 4:** Record the numbers in the notes file. Set `PERF_POLICY`, adding fallbacks in the spec's order (§5.3) only until pan/zoom average ≥ 55 fps. If all three are on and it is still below that, **stop and report to the user**: Approach A is reopened.
- [ ] **Step 5:** Commit `spike: measure 200 live figures; set perf policy`.

### Task 7: Store and viewport

**Files:**
- Create: `src/store/editorStore.ts`, `src/canvas/viewMath.ts`, `src/canvas/Viewport.tsx`, `src/canvas/GridLayer.tsx`
- Modify: `src/App.tsx`
- Test: `src/store/__tests__/editorStore.test.ts`, `src/canvas/__tests__/viewMath.test.ts`, `e2e/viewport.spec.ts`

**Interfaces:**
- Consumes: history, commands, `footprintOf`.
- Produces (`viewMath.ts`): `type View = { panX: number; panY: number; zoom: number }`; `MIN_ZOOM = 0.25`, `MAX_ZOOM = 3`; `zoomAt(v: View, cursor: { x: number; y: number }, factor: number): View` (the world point under the cursor stays fixed; clamped); `clientToScreen(v: View, client: { x: number; y: number }): ScreenPoint` (client px relative to the viewport → unscaled canvas px).
- Produces (`editorStore.ts`, Zustand `useEditor`), state: `{ history: History; selection: string[]; mode: "edit" | "view"; tool: "select" | "connect" | "zone" | "text"; view: View; interacting: boolean }`. Actions:
  - `dispatch(fn: (d: Diagram, ctx: CommandCtx) => Diagram | null): boolean` (commits; returns false if refused)
  - `undo()`, `redo()`
  - `select(ids: string[], additive?: boolean)`, `clearSelection()`
  - `setMode`, `setTool`, `setView(v: View)`, `setInteracting(b: boolean)`
  - `loadDiagram(d: Diagram)` (resets history and selection)
  - selector `useDiagram(): Diagram` (= `history.present`)
- Viewport renders `data-testid="canvas"`, applies `translate(panX,panY) scale(zoom)` to an inner `data-testid="world"`, handles wheel → `zoomAt` (factor `1.1` per notch), space+drag or middle-drag → pan, and sets `interacting` while panning or zooming (cleared 150 ms after the last wheel event). GridLayer draws a diamond pattern of `TILE_W × TILE_H` in `--line` on `--ground`, filling the visible area.

- [ ] **Step 1: Write failing tests:** `zoomAt` keeps the cursor's world point fixed (to 1e-6) and clamps at 0.25 and 3; store: `dispatch` of a refused command leaves `history` unchanged and returns false; `loadDiagram` empties `past`. e2e: a wheel-up over the canvas increases the zoom shown in `data-zoom` on `world`; space+drag changes `data-pan`.
- [ ] **Step 2:** Run → FAIL. **Step 3:** Implement. **Step 4:** Run unit + e2e → PASS.
- [ ] **Step 5:** Commit `feat(canvas): editor store, pan/zoom viewport and iso grid`.

### Task 8: Nodes on the canvas

**Files:**
- Create: `src/canvas/NodeLayer.tsx`, `src/canvas/NodeFigure.tsx`, `src/canvas/nodePlacement.ts`
- Test: `src/canvas/__tests__/nodePlacement.test.ts`, `e2e/nodes.spec.ts`, `e2e/fixtures/two-nodes.schloopy.json`

**Interfaces:**
- Consumes: `getIcon`, `nodeFootprint`, `compareDepth`, `footprintCorners`, `PERF_POLICY`, `useEditor`.
- Produces (`nodePlacement.ts`): `figureBox(f: Footprint, cal: Calibration): { left: number; top: number; width: number; height: number }`. This is the canvas-px box for the 400×320 figure frame: width `400·cal.scale·(f.size.w/2)`, height in the same 5:4 ratio, with the frame's bottom-centre on the footprint's bottom corner, plus `dx`, `dy`.
- Each node renders `<div data-node-id=… data-icon-id=…>` in depth order: an SVG hit diamond (footprint), a figure host `div` positioned by `figureBox` (`pointer-events: none` and `tabindex="-1"` in edit mode, because the package sets `tabindex=0`), and a label below (single line, ellipsis after 24ch; the full text sits in `title`). `NodeFigure` mounts once per node id via `icon.mount` and pushes option changes through `update`. Theme comes from the resolved diagram theme, and `play` is `node.play && !settings.stillAll && !(PERF_POLICY.pauseDuringInteraction && interacting)`. An unknown `iconId` renders a dashed placeholder box showing the id. Apply the remaining `PERF_POLICY` fallbacks if Task 6 enabled them: `unmountOffscreen` mounts only figures whose `figureBox` intersects the viewport plus one viewport of margin; `snapshotBelowZoom` replaces figures below that zoom with an `<img>` of their rest-pose SVG (serialised once per icon and theme).

- [ ] **Step 1: Write failing tests:** `figureBox` puts a 2×2 at (0,0) with scale 0.75 to width 300 and bottom-centre at `worldToScreen({x:2,y:2})`. e2e: load `two-nodes` (one `hairline/router`, one `gone/x`) through a test hook `window.__schloopy.load(json)` (dev builds only) → both `[data-node-id]` exist, the router host contains an `svg`, the unknown one shows the placeholder, and the router host's computed `pointer-events` is `none`.
- [ ] **Step 2:** Run → FAIL. **Step 3:** Implement (including the dev-only test hook in `main.tsx`). **Step 4:** Run → PASS.
- [ ] **Step 5:** Commit `feat(canvas): render nodes with live Hairline figures`.

### Task 9: Library panel and placing nodes

**Files:**
- Create: `src/ui/LibraryPanel.tsx`, `src/canvas/DropGhost.tsx`
- Modify: `src/App.tsx`, `src/canvas/Viewport.tsx`
- Test: `e2e/library.spec.ts`

**Interfaces:**
- Consumes: `searchIcons`, `subscribeIcons`, `addNode`, `clientToScreen`, `screenToWorld`, `snapToTile`.
- Produces: left panel with a search input and sections per pack ("Hairline", "Schloopy", "My icons"), each item `[data-icon-id]` showing a static thumbnail (a figure mounted with `play:false, interactive:false` at 64 px, mounted only while visible). HTML5 drag of an item onto the canvas shows `DropGhost` (footprint diamond, red-tinted if it would overlap) and drops at the tile under the footprint's centre. A refused drop does nothing. Double-clicking an item adds it at the nearest free tile to the viewport centre.

- [ ] **Step 1: Write failing e2e:** typing "rack" leaves `[data-icon-id="hairline/cabinet"]` visible and hides `hairline/router`; dragging Router onto the canvas adds one `[data-node-id]`; dragging a second Router onto the same spot adds none.
- [ ] **Step 2:** Run → FAIL. **Step 3:** Implement. **Step 4:** Run → PASS.
- [ ] **Step 5:** Commit `feat(ui): icon library panel with drag-to-place`.

### Task 10: Selection and moving

**Files:**
- Create: `src/canvas/SelectionOverlay.tsx`, `src/canvas/useCanvasPointer.ts`
- Test: `e2e/selection.spec.ts`

**Interfaces:**
- Consumes: `select`, `moveItems`, `setInteracting`.
- Produces: in the select tool, click on a node/zone/text selects it; shift-click toggles; drag on empty canvas draws a marquee (items whose footprint centre is inside get selected). Dragging a selected item moves the whole selection as a ghost snapped to whole tiles and commits one `moveItems` on release (one undo step); a refused move snaps back. Selected nodes show their footprint outlined in `--accent`.

- [ ] **Step 1: Write failing e2e:** click selects (`data-selected="true"`); shift-click a second node → 2 selected; marquee over both → 2 selected; drag one by 3 tiles → its `data-tile` changes by 3 and Cmd+Z restores it in one step; dragging onto another node snaps back.
- [ ] **Step 2:** Run → FAIL. **Step 3:** Implement. **Step 4:** Run → PASS.
- [ ] **Step 5:** Commit `feat(canvas): select, marquee and drag-move with snapping`.

### Task 11: Keyboard shortcuts

**Files:**
- Create: `src/ui/useShortcuts.ts`
- Test: `src/ui/__tests__/useShortcuts.test.tsx`, `e2e/shortcuts.spec.ts`

**Interfaces:**
- Produces: Delete/Backspace → `deleteItems(selection)`; Cmd/Ctrl+Z undo; Cmd/Ctrl+Shift+Z and Ctrl+Y redo; Cmd/Ctrl+D `duplicateItems` (the copies become the selection); Cmd/Ctrl+A selects all; arrows nudge the selection by one tile (one undo step per keypress); Esc clears the selection and returns to the select tool; `V`, `C`, `Z`, `T` pick the tools. All are ignored in view mode except Esc. **None fire while focus is in an `input`, `textarea`, `select` or `[contenteditable]`.**

- [ ] **Step 1: Write failing tests:** Delete removes the selected node; Cmd+D creates one copy at +2,+2; ArrowRight moves the node +1 in x. **Review Focus 1:** with a node selected and focus in the Inspector's label input, Backspace and Cmd+A edit the text and the node still exists.
- [ ] **Step 2:** Run → FAIL. **Step 3:** Implement. **Step 4:** Run → PASS.
- [ ] **Step 5:** Commit `feat(ui): keyboard shortcuts that respect text fields`.

### Task 12: Connectors

**Files:**
- Create: `src/canvas/ConnectorLayer.tsx`, `src/canvas/connectorTool.ts`, `src/styles/flow.css`
- Test: `e2e/connectors.spec.ts`

**Interfaces:**
- Consumes: `addConnector`, `updateItem`, `routeConnector`, `routeToPathD`, `nodeFootprint`.
- Produces: the connect tool (`C`): press on a node, drag, release on another node → `addConnector` (a live dashed preview follows the pointer). ConnectorLayer renders each connector as `<path data-connector-id>` below the nodes, 1.5 px `--ink` stroke, `stroke-dasharray: 6 5` when `dashed`, and one arrowhead: at the target end, or at the source end when `flow: "backward"`. Clicking a connector selects it; double-clicking adds a waypoint at the snapped tile; waypoints show handles when selected and can be dragged or deleted (Delete with the handle focused). Flow animation (`flow !== "none"`) is the CSS class `.flow-forward` / `.flow-backward` (dashoffset keyframes, 1.2 s linear loop), applied only in view mode and only when reduced motion is off.

- [ ] **Step 1: Write failing e2e:** dragging from node A to node B in the connect tool creates one `[data-connector-id]`; releasing on empty canvas creates none; deleting A removes the connector; double-clicking the connector adds a waypoint and the path gains a corner.
- [ ] **Step 2:** Run → FAIL. **Step 3:** Implement. **Step 4:** Run → PASS.
- [ ] **Step 5:** Commit `feat(canvas): connectors with waypoints and flow styling`.

### Task 13: Zones and text labels

**Files:**
- Create: `src/canvas/ZoneLayer.tsx`, `src/canvas/TextLayer.tsx`, `src/canvas/zoneTool.ts`
- Test: `e2e/zones-text.spec.ts`

**Interfaces:**
- Consumes: `addZone`, `addText`, `updateItem`, `moveItems`.
- Produces: the zone tool (`Z`) drags out a rectangle in tile space (corners snapped; minimum 1×1); zones render beneath connectors as projected parallelograms with a 1 px dashed `--muted` outline and a fill of `--ground` mixed 4% with `--ink` (tone `neutral`) or `--accent` (tone `accent`), with the label at the top-left edge. The text tool (`T`) click places a `TextLabel` and focuses inline editing; an empty text on blur deletes it. Zones and texts select and move like nodes (Task 10), and resize handles on a selected zone's corners change `from`/`to`.

- [ ] **Step 1: Write failing e2e:** a zone drag from tile (0,0) to (4,3) creates `[data-zone-id]` with `data-from="0,0" data-to="4,3"`; the text tool click, typing "VPC" and Enter creates `[data-text-id]` with that text; dragging a zone corner handle resizes it.
- [ ] **Step 2:** Run → FAIL. **Step 3:** Implement. **Step 4:** Run → PASS.
- [ ] **Step 5:** Commit `feat(canvas): zones and text labels`.

### Task 14: Inspector, toolbar, modes and theme

**Files:**
- Create: `src/ui/Inspector.tsx`, `src/ui/Toolbar.tsx`, `src/ui/NodePopover.tsx`, `src/ui/useResolvedTheme.ts`
- Test: `e2e/inspector-modes.spec.ts`

**Interfaces:**
- Consumes: `updateItem`, `setTitle`, `setSettings`, `setMode`, store `mode`, `settings`.
- Produces:
  - **Inspector** (right panel, edit mode only) edits the single selected item. A node has label, description (textarea), intensity slider 0–1 step 0.05, and a play toggle. A connector has style, flow and label. A zone has label and tone. A text has text and size. Text edits commit on blur or Enter (one undo step each); sliders commit on release.
  - **Toolbar**: editable title, tool buttons, undo/redo, Edit/View toggle, "Still all" toggle (`settings.stillAll`, undoable), theme menu (auto/light/dark → `settings.theme`; sets `data-theme` on `<html>`), and the File menu placeholder filled in by Tasks 16–18.
  - **View mode**: Inspector and library hidden, the tools disabled, figure hosts get `pointer-events: auto`, flows animate, and clicking a node opens `NodePopover` with its label, its description and the live figure read-out (`onRead` text).

- [ ] **Step 1: Write failing e2e:** select a node, type a label in the Inspector → the label under the node updates, and one Cmd+Z reverts it; toggle View → the figure host's computed `pointer-events` is `auto`, `.flow-forward` paths exist, and clicking a node shows the popover with its description; toggle the theme to dark → `--ground` resolves to `rgb(8, 9, 10)`.
- [ ] **Step 2:** Run → FAIL. **Step 3:** Implement. **Step 4:** Run → PASS.
- [ ] **Step 5:** Commit `feat(ui): inspector, toolbar, view mode and theming`.

### Task 15: Browser storage, diagram list and autosave

**Files:**
- Create: `src/persistence/db.ts`, `src/persistence/autosave.ts`, `src/persistence/tabSync.ts`, `src/ui/DiagramList.tsx`, `src/ui/StorageBanner.tsx`
- Test: `src/persistence/__tests__/db.test.ts`, `src/persistence/__tests__/autosave.test.ts`, `e2e/persistence.spec.ts`

**Interfaces:**
- Produces (`db.ts`, using idb, database `schloopy` v1, stores `diagrams` (key `id`) and `myIcons` (key `id`)):
  - `openLocalDb(): Promise<LocalDb | null>` (null if IndexedDB is unavailable or `open` throws)
  - `LocalDb`:
    - `listDiagrams(): Promise<{ id; title; updatedAt: number }[]>` (newest first)
    - `getDiagram(id)`, `putDiagram(d: Diagram): Promise<number>` (returns the new `updatedAt`), `deleteDiagram(id)`
    - `listMyIcons(): Promise<UserIcon[]>`, `putMyIcon(icon: UserIcon)`, `deleteMyIcon(id)`
  - last opened id in `localStorage["schloopy:lastDiagram"]`
- Produces (`autosave.ts`): `createAutosaver(save: (d: Diagram) => Promise<unknown>, delayMs = 500): { schedule(d: Diagram): void; flush(): Promise<void>; dispose(): void }`. It saves only the latest diagram, and a failure is reported via an `onError` option.
- Produces (`tabSync.ts`): `createTabSync(channel = "schloopy"): { announce(id: string, updatedAt: number): void; onRemoteSave(cb: (id: string, updatedAt: number) => void): () => void }` over BroadcastChannel.
- App start: open the store, then load the last diagram (or create "Untitled diagram" if there is none). DiagramList (a sidebar drawer from the toolbar) creates, opens, renames, duplicates and deletes (with a confirm dialog) diagrams, flushing autosave before switching.

- [ ] **Step 1: Write failing tests** (fake-indexeddb): put/get/list order; delete; the autosaver with fake timers coalesces 5 schedules into 1 save of the last diagram. e2e: add a node, reload → the node is still there; create a second diagram, switch back → the first is intact.
  - **Review Focus 2:** with `indexedDB.open` stubbed to throw (via `page.addInitScript`), the app loads, nodes can be added, and the banner text "This browser isn't saving your diagrams. Use Save to keep a file." is visible.
  - **Review Focus 3:** two pages on the same diagram; page B adds a node → page A shows "This diagram was changed in another tab" with a Reload button, and page A's next edit does not save (B's node survives A's reload).
- [ ] **Step 2:** Run → FAIL. **Step 3:** Implement. **Step 4:** Run → PASS.
- [ ] **Step 5:** Commit `feat(persistence): local diagrams, autosave and tab conflict guard`.

### Task 16: Diagram files (save / open)

**Files:**
- Create: `src/persistence/files.ts`
- Modify: `src/ui/Toolbar.tsx` (File → Save to file, Open file…)
- Test: `src/persistence/__tests__/files.test.ts`, `e2e/files.spec.ts`

**Interfaces:**
- Consumes: `loadDiagram`, `LocalDb.putDiagram`, `useEditor.loadDiagram`.
- Produces: `fileName(title: string): string` (lowercase, non-alphanumerics → `-`, trimmed, empty → `diagram`, + `.schloopy.json`); `diagramToBlob(d: Diagram): Blob` (pretty JSON, `application/json`); `readDiagramFile(file: File): Promise<LoadResult>` (bad JSON → `ok:false`, "Not a Schloopy diagram file"). Open imports as a **new** diagram (new `id`, same title + " (imported)" if the title already exists), opens it, and shows warnings in a dismissible toast. A failed open changes nothing and shows the error.

- [ ] **Step 1: Write failing tests:** `fileName("My AWS: prod")` → `"my-aws-prod.schloopy.json"`; a round trip blob → `readDiagramFile` deep-equals; garbage → `ok:false`. e2e: Save downloads a file whose JSON passes `loadDiagram`; opening it adds a new entry to the diagram list and keeps the current one.
- [ ] **Step 2:** Run → FAIL. **Step 3:** Implement. **Step 4:** Run → PASS.
- [ ] **Step 5:** Commit `feat(persistence): save and open diagram files`.

### Task 17: User SVG icons and My icons

**Files:**
- Create: `src/icons/adapters/staticSvg.ts`, `src/persistence/importSvg.ts`, `src/icons/myIcons.ts`
- Modify: `src/ui/LibraryPanel.tsx` (Import SVG button in "My icons"), `src/ui/Inspector.tsx` (calibration fields for a selected user-icon node: scale, dx, dy, footprint w/h, which update the icon in My icons and the embedded copy)
- Test: `src/persistence/__tests__/importSvg.test.ts`, `src/icons/__tests__/myIcons.test.ts`, `e2e/user-icons.spec.ts`

**Interfaces:**
- Produces:
  - `staticSvgIcon(u: UserIcon): IconDefinition`: id `user/<u.id>`, `kind: "static"`, renders `<img src=svgDataUrl alt=name draggable=false>`, and `update` is a no-op except for `label`.
  - `MAX_SVG_BYTES = 1_048_576`.
  - `readSvgFile(file: File): Promise<{ ok: true; icon: UserIcon } | { ok: false; error: string }>`: refuses > 1 MB ("SVG files must be 1 MB or smaller") or a non-`<svg>` root ("That file isn't an SVG"); default footprint 2×2 and calibration `{scale:1,dx:0,dy:0}`.
  - `mergeFileIcons(mine: UserIcon[], fromFile: UserIcon[]): { add: UserIcon[]; idMap: Record<string, string> }`, the spec §8 conflict rule: same id with the same content → nothing; a missing id → offered for adding; same id with different content → the copy is added under a new id.
  - `syncMyIconsToRegistry(icons: UserIcon[]): void`.
  - Placing a user icon embeds it in the diagram (`embedUserIcon`), and a diagram renders user nodes from its own `userIcons`, falling back to My icons.

- [ ] **Step 1: Write failing tests:** 2 MB file → size error; a PNG renamed `.svg` → not-SVG error; the three `mergeFileIcons` cases.
  - **Review Focus 4:** an SVG containing `<script>window.__pwned=1</script>` and `onload="window.__pwned=1"` is imported and placed, and `window.__pwned` stays undefined.
  - e2e: import → the icon appears under "My icons" in a second diagram too; placing it adds it to the diagram's `userIcons` (checked via a saved file).
- [ ] **Step 2:** Run → FAIL. **Step 3:** Implement. **Step 4:** Run → PASS.
- [ ] **Step 5:** Commit `feat(icons): import static SVG icons into My icons`.

### Task 18: Export SVG and PNG

**Files:**
- Create: `src/export/composeSvg.ts`, `src/export/png.ts`, `src/ui/ExportDialog.tsx`
- Test: `src/export/__tests__/composeSvg.test.ts`, `e2e/export.spec.ts`

**Interfaces:**
- Consumes: the rendered `world` DOM, diagram, `figureBox`.
- Produces:
  - `composeDiagramSvg(world: HTMLElement, d: Diagram, opts: { selectionIds?: string[]; padding?: number; background: "transparent" | "ground" }): SVGSVGElement`, with padding defaulting to 32. It works as follows:
    - Bounds come from the union of exported items' screen boxes plus the padding.
    - Grid is excluded. Zones, connectors and texts are cloned.
    - Each figure's `<svg>` is cloned into a nested `<svg>` at its `figureBox`, with every element's computed `stroke`, `fill`, `stroke-width`, `stroke-dasharray`, `stroke-linejoin`, `stroke-linecap`, `vector-effect` and `opacity` inlined and classes removed.
    - Static icons become `<image href=dataUrl>`.
    - Labels become `<text>`.
    - Figures are captured as they are at the time of export, so the caller first switches every figure to rest: it sets `play:false` and waits two frames.
  - `svgToPngBlob(svg: SVGSVGElement, scale: 1 | 2 | 4): Promise<Blob>` (via `Image` + canvas).
  - The Export dialog has format (SVG/PNG), scope (all / selection), scale, and background, then downloads `<slug>.svg|png`.

- [ ] **Step 1: Write failing tests:** for a synthetic world with one zone and one text in jsdom, the composed SVG has a `viewBox` equal to its bounds + 32 and contains no `class` attributes. e2e: on the two-nodes fixture, the SVG export downloads a file containing `<svg` and at least one nested `<svg`, and the PNG export at 2× has width = 2 × the SVG width (read from the PNG header).
- [ ] **Step 2:** Run → FAIL. **Step 3:** Implement. **Step 4:** Run → PASS.
- [ ] **Step 5:** Commit `feat(export): static SVG and PNG export`.

### Task 19: Whole-app verification

**Files:**
- Create: `e2e/journey.spec.ts`, `docs/superpowers/notes/2026-12-08-perf-final.md`

- [ ] **Step 1: Write the journey e2e:**
  - Create a diagram, place 4 package icons, and connect 3 pairs (one dashed, one with forward flow).
  - Add a zone around two nodes and a text label, then undo and redo the last 3 steps.
  - Switch to View and back, save the file, delete the diagram, and open the file.
  - The diagram matches the pre-save JSON (ignoring `id` and title suffix).
- [ ] **Step 2:** Run the full suite `pnpm typecheck && pnpm test && pnpm e2e` on all three browsers. Expected: all PASS.
- [ ] **Step 3:** Load `perf-200` into the real app and measure pan, zoom and drag of 10 selected nodes as in Task 6. Record the numbers in the notes file. They must be ≥ 55 fps average, or note the shortfall and adjust `PERF_POLICY` (with a re-measure).
- [ ] **Step 4:** Commit `test: end-to-end journey and final perf check`.
