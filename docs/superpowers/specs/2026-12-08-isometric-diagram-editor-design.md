# Isometric Diagram Editor — Design

Date: 2026-12-08
Status: awaiting approval
Working name: **Schloopy** (taken from the repo folder; rename freely)

## 1. Intent

Build, from scratch, a browser-based isometric diagram editor in the spirit of FossFLOW / Isoflow: place icons on an isometric grid, connect them, group them into zones, label them, save and share the result.

The reason to build our own rather than fork: **animated, interactive isometric figures are the core feature**, not an add-on. The icon system is built on [Hairline](https://hairline.lucasmarkes.com/) (MIT, `@lucasmarkes/hairline`), whose figures are isometric line drawings that move and answer the pointer. FossFLOW/Isoflow assume static image icons; retrofitting live figures into them is the wrong starting point, and FossFLOW appears unmaintained.

Decided by the user:
- Build from scratch, not a fork.
- Use Hairline for animated isometric icons.
- Grow the icon library **ourselves**, at development time, using Hairline's `hairline-create` / `hairline-adopt` agent skills. End users pick from a shipped library; they do not generate icons with AI inside the app.

## 2. Goals, non-goals, anti-goals

### Goals (v1)
1. An infinite isometric (2:1) grid with smooth pan and zoom.
2. A searchable icon library panel; drag icons onto the grid, where they snap to tiles.
3. Nodes: select, multi-select, move, delete, duplicate, label, description, per-node animation settings.
4. Connectors between nodes, routed along the grid, with style (solid/dashed), optional label, and optional animated "flow" direction.
5. Zones (isometric rectangles grouping nodes, with a label) and free text labels.
6. Undo/redo for every edit.
7. Two modes: **Edit** (build the diagram) and **View** (read-only; figures answer the pointer, flows animate).
8. Local-first persistence: several diagrams per browser with a simple diagram list, autosave, a browser-wide "My icons" library, plus open/save a `.json` diagram file.
9. Export: static PNG and SVG (figures in their rest pose).
10. Light and dark themes.
11. Icon sources: the Hairline package figures, our own Hairline figures, and user-imported static SVG icons.
12. A starter library of our own Hairline figures for common architecture nodes (see §7.4).

### Non-goals (v1)
- Accounts, backend, cloud storage, real-time collaboration.
- In-app AI icon generation (explicitly deferred; the icon format must not rule it out later).
- Animated export (GIF/video). A self-contained animated HTML viewer export is the likely next step after v1 (§10).
- Auto-layout, obstacle-avoiding connector routing (A*), multiple pages per diagram.
- Importing FossFLOW/Isoflow files.
- Mobile/touch-first editing (view mode should work on touch; editing targets desktop).

### Anti-goals (would be failure even if it "works")
- **Motion that hurts readability.** A diagram where everything wobbles at once is worse than a static one. Motion stays calm by default, honours `prefers-reduced-motion`, and every node can be stilled.
- **Animation as a gimmick bolted on.** Figures must sit correctly on the grid at the same projection; a figure floating off its tile or drawn at a different angle breaks the whole look.
- **Laggy editing.** Dragging, panning and zooming must stay smooth (target 60 fps) with ~200 nodes on a mid-range laptop.
- **Lock-in.** The diagram file is plain, versioned, documented JSON.
- **Shipping brand marks.** Hairline's "Marks" shelf (Vercel, Mastra, Notion logos) belongs to its owners and is excluded.

## 3. Constraints

- **Hairline's projection is fixed:** default camera `Cam(45, 0.5, S)`: azimuth 45°, `k = sin(elevation) = 0.5`, i.e. the standard 2:1 dimetric "game isometric" view. +x runs down-right, +y down-left, z up. Our grid must use exactly this projection.
- **Every Hairline figure is self-framed:** drawn in its own `400 × 320` viewBox with its own camera, fitted and centred. It is not placed in a shared world. The editor therefore treats each figure as a sprite occupying a tile footprint, positioned with per-icon calibration (§7.2).
- **Figures are live DOM:** each renders an `<svg>` into a host `<div>` and drives it with JS. This rules out canvas/WebGL rendering of nodes.
- **Hairline's pointer handling attaches to the figure's own stage element** (`HL.pointer(stage, …)`). This conflicts with editor dragging unless managed (§6).
- **Plate colour must match the background:** Hairline fills its solids with the ground colour (`--hairline-plate`). The canvas ground colour and `--hairline-plate` come from the same theme token.
- **The npm package does not export its engine.** `@lucasmarkes/hairline` exports only `.` (vanilla figure functions) and `./react`. Figures made with `hairline-create` are written against `kernel.js` (the package's `src/core`, shipped in the skill folder). We vendor that kernel.
- **Licence:** Hairline is MIT (© 2026 Lucas Marques). Keep its notice in `THIRD_PARTY_NOTICES.md` for both the npm package and the vendored kernel.

## 4. Approaches considered

| | Approach | Trade-off | Verdict |
|---|---|---|---|
| A | **React + TypeScript + Vite, layered DOM canvas.** One transformed viewport; SVG layers for grid, zones, connectors; nodes as positioned `<div>` hosts for live Hairline figures. | Native fit for Hairline (SVG DOM, has a React entry). Comfortable to a few hundred nodes, which covers real diagrams. | **Chosen** (Claude's call; the user handed over the technical choice). |
| B | Canvas/WebGL engine (PixiJS, Konva). | Scales to thousands of objects, but Hairline figures would have to be rasterised, losing animation and pointer response, the reason for the project. | Rejected. |
| C | Same as A but vanilla TS or Svelte. | Lighter, but gives up `@lucasmarkes/hairline/react` and React's panel/UI ecosystem for no real gain. | Rejected. |

## 5. Architecture

### 5.1 Stack (Claude's calls)
- React 18+, TypeScript (strict), Vite.
- State: Zustand store; history via immutable snapshots (diagrams are small), capped at 200 steps.
- UI components: Radix primitives + plain CSS modules/CSS variables (no heavy design-system dependency; the look should follow Hairline's quiet monochrome style).
- Tests: Vitest (pure logic), Playwright (end-to-end).
- Package manager: pnpm.

### 5.2 Layout

```
src/
  core/            pure TS, no DOM: geometry, model types, routing, history, (de)serialisation, migrations
  icons/
    registry.ts    IconDefinition registry + search
    adapters/
      hairlinePackage.ts   wraps @lucasmarkes/hairline figure functions
      hairlineKernel.ts    mounts our own figures on the vendored kernel
      staticSvg.ts         user-imported static SVGs
    vendor/hairline-kernel.js   vendored, unmodified, pinned (keep its sha256 header)
    figures/<name>.js           our Hairline figures, exactly as hairline-create produced them
    manifest.ts                 metadata for every shipped icon (§7.2)
  canvas/          React: Viewport, GridLayer, ZoneLayer, ConnectorLayer, NodeLayer, NodeFigure, SelectionOverlay
  ui/              Toolbar, LibraryPanel, Inspector, ModeToggle, dialogs
  store/           Zustand store, commands, selectors
  export/          PNG/SVG export
  persistence/     autosave, file open/save
library/           working area for authoring figures with the Hairline skills (not shipped)
```

`core/` must not import React or touch the DOM, so it is fully unit-testable.

### 5.3 Coordinates and rendering

- **World:** integer tile coordinates `(x, y)`; ground plane only (no stacking in v1).
- **Projection (matches Hairline's default camera):** with tile width `TW` and tile height `TH = TW / 2`:
  - `screenX = (x − y) · TW / 2`
  - `screenY = (x + y) · TH / 2`
  - and the inverse for hit-testing the pointer onto the ground plane.
- **Viewport:** one container with a CSS `transform: translate(...) scale(...)` for pan/zoom. All layers live inside it, so they move together. Zoom range about 0.25×–3×, zooming around the cursor.
- **Layer order (back to front):** ground + grid (SVG pattern of diamonds) → zones → connectors → nodes (depth-sorted) → selection/handles overlay (screen-space UI).
- **Depth sorting:** nodes are painted in ascending `x + y` (then `x`), the same rule Hairline uses inside a figure, so nearer nodes cover farther ones.
- **Offscreen cost:** Hairline's single frame loop already sleeps figures that are offscreen and settled. The builder should confirm this holds inside a CSS-scaled container; if not, virtualise node mounting by viewport.
- **Performance spike first (Claude's call):** before building the canvas UI, spike 200 live figures in a CSS-scaled viewport (fixture: 200 nodes, 20 with `play` on, the rest at rest) and measure pan/zoom/drag. If it falls short, these give way, in order: (1) figures pause their animation during an active pan, zoom or drag and resume on release; (2) figures outside the viewport are unmounted; (3) zoomed far out (below ~0.5×), figures are swapped for a static snapshot of their rest pose. Figures are never rasterised at normal zoom. Only if all three fail is Approach A reopened.
- **Connectors vs figures:** connectors are drawn beneath nodes on purpose. They end at the edge of a node's footprint diamond (at the midpoint of the side facing the route), so the opaque figure covering a connector's end reads as "plugged in", not hidden.
- **Zones** are drawn below everything except the grid, with a very light tint (or none) and a dashed outline, so the figures' ground-coloured plates still sit cleanly on top.

## 6. Modes and interaction

### Edit mode (default)
- Figures **do not receive pointer events** (`pointer-events: none` on the figure host). The editor owns the pointer: each node has its own hit area (its footprint diamond plus the figure's visible bounding box).
- Click selects; shift-click adds; drag on empty canvas marquee-selects; space-drag or middle-drag pans; wheel zooms.
- Dragging nodes snaps them to tiles; nodes may not overlap footprints (the drop is refused and a ghost shows where it would land).
- Per-node `play` (Hairline's auto-walk "tour") still runs in edit mode if that node has it enabled, so the author sees the motion they configured.
- Keyboard: Delete, Cmd/Ctrl+Z / Shift+Z, Cmd/Ctrl+D duplicate, Cmd/Ctrl+A, arrows nudge by one tile, Esc deselects.

### View mode
- Read-only. Figure hosts receive pointer events, so **figures answer the pointer** the way Hairline intends.
- Connector flows animate (moving dashes along the path, CSS `stroke-dashoffset`).
- Clicking a node shows its label and description in a small popover.
- Under `prefers-reduced-motion`: flows hold still; Hairline already lands springs and tweens at once.

### Node animation settings (Inspector)
- `intensity` (0–1, Hairline's one dial; default 0.5).
- `play` (auto-walk the figure even without a pointer; default off).
- A global "still all" toggle in the toolbar (also persisted per diagram).

## 7. Icon system

### 7.1 The contract
Every icon, whatever its source, implements one interface:

```ts
interface IconDefinition {
  id: string;                 // stable, e.g. "hairline/router", "schloopy/database", "user/<uuid>"
  name: string;
  pack: "hairline" | "schloopy" | "user";
  tags: string[];             // for search
  kind: "animated" | "static";
  footprint: { w: number; h: number };            // in tiles
  calibration: { scale: number; dx: number; dy: number }; // fits the 400×320 frame onto the footprint
  mount(host: HTMLElement, opts: IconOptions): IconHandle;
}
interface IconOptions { intensity: number; play: boolean; theme: "light" | "dark"; label: string }
interface IconHandle { update(opts: Partial<IconOptions>): void; destroy(): void }
```

Adapters:
- **`hairlinePackage`** wraps the vanilla functions from `@lucasmarkes/hairline` (`router(host, opts)` → `{ update, destroy }`). Lazy-import each figure so the bundle carries only the figures in use.
- **`hairlineKernel`** mounts our own figures. A `hairline-create` figure file ends with `hairline({ name, means, rules, range, tour, mount })` and calls `HL.*`. The adapter does what Hairline's `bench.html` does: inject the kernel CSS once, create the `400×320` `<svg>` in the host, provide a `read` sink (its text becomes the node's hover caption in View mode), map intensity 0–1 onto the figure's `range` (two straight lines meeting at 0.5, as in the bench), and use `HL.tour(stage, figure.tour || HL.LAP)` for `play`. Figure files stay **byte-for-byte as the skill produced them**; a small Vite plugin turns each into an ES module bound to the vendored kernel (it provides `HL` and a `hairline` collector).
- **`staticSvg`**: renders an imported SVG with `<img>` (safer than inlining untrusted SVG). No animation. The user is responsible for the drawing being 2:1 isometric; they adjust calibration in the Inspector after import. Imported SVGs are stored inside the diagram file (data URL) so files stay self-contained.

### 7.2 Calibration
Hairline figures are self-framed, so each shipped icon has hand-tuned `footprint` and `calibration` values in `manifest.ts`, so that its base sits on its tiles. Provide a dev-only **calibration page** that shows every icon on the grid with draggable offset/scale and copies the values out. Default footprint: 2×2 tiles.

### 7.3 Theming
One set of theme tokens drives the canvas and every figure: the ground colour = `--hairline-plate`; also `--hairline-hi/edge/mid/lo/stroke`. The kernel's palette classes (`sil`, `hi`, `lo`, `dot`, …) must resolve to the same tokens as the package's figures, so our figures and the package's look identical side by side. Connectors, zones and grid use the same restrained palette: hairline strokes, one accent.

### 7.4 Authoring our own library
Workflow (development time, in Claude Code):
1. Install the skills: `npx skills add lucasmarkes/hairline` (gives `hairline-create` and `hairline-adopt`).
2. For each new figure, run `/hairline-create <idea>` (or `/hairline-adopt <icon.svg>` from an existing icon) inside `library/<name>/`. The skill writes `<name>.js` and an `hairline-<name>.html` bench page, and checks it against its 10 rules, its validator and its screenshot sheet. A figure is not accepted unless `validate.mjs` passes and the look sheet has been reviewed.
3. Copy `<name>.js` unchanged to `src/icons/figures/`, add its manifest entry (name, tags, footprint, calibration), and calibrate it on the calibration page.

**Review (decided by the user):** Claude authors each figure and reviews its look sheet itself, under the skill's rules. Figures go into the library as they pass. At the end, the user gets one **gallery page** showing every new figure (rest pose, playing, light and dark) and can send any back for changes. v1 may ship with fewer than 10 if some do not reach the bar; package figures or user icons cover the gaps. Until a figure lands, the editor works with package figures only, so the library is not on the editor's critical path.

Starter set for v1 (about 10, chosen to fill gaps in the package's 33): database, message queue, cache, load balancer, compute/server, object storage bucket, user/client, internet/cloud, API gateway, serverless function. The builder should check each against existing package figures first (e.g. Router, Hub, Cabinet, Stack, Laptop) and reuse where one already fits.

Hairline's style rules apply to every figure we add, notably **no words inside a figure** (names go in the node label below it) and **a single highlight colour**.

## 8. Data model and persistence

```ts
interface Diagram {
  schemaVersion: 1;
  id: string;
  title: string;
  nodes: Node[];
  connectors: Connector[];
  zones: Zone[];
  texts: TextLabel[];
  userIcons: { id: string; name: string; svgDataUrl: string; footprint; calibration }[];
  settings: { theme: "light" | "dark" | "auto"; stillAll: boolean };
  view: { panX: number; panY: number; zoom: number };
}
interface Node { id; iconId: string; tile: { x: number; y: number }; label?: string; description?: string; intensity: number; play: boolean }
interface Connector {
  id; from: { nodeId: string }; to: { nodeId: string };
  waypoints: { x: number; y: number }[];   // optional user-added bends, tile coords
  style: "solid" | "dashed"; flow: "none" | "forward" | "backward"; label?: string;
}
interface Zone { id; from: { x; y }; to: { x; y }; label?: string; tone: "neutral" | "accent" }
interface TextLabel { id; tile: { x; y }; text: string; size: "s" | "m" | "l" }
```

- **Connector routing (v1):** orthogonal in grid space (L-shaped through tile centres, via any waypoints), drawn as projected polylines with small rounded corners. No obstacle avoidance.
- **Undo scope:** every change to the diagram model (nodes, connectors, zones, texts, node settings, user icons, title). Pan, zoom, selection and mode switches are not undoable.
- **Several diagrams per browser (decided by the user):** IndexedDB holds a `diagrams` store (one record per diagram, plus `updatedAt`) and a `myIcons` store. A simple **diagram list** (home screen or sidebar) creates, opens, renames, duplicates and deletes diagrams. On load, the app reopens the last diagram you had open.
- **Autosave:** debounced (≈500 ms) to that diagram's record. There is no "unsaved" state inside the browser; switching diagrams never loses work.
- **My icons (decided by the user):** an imported SVG goes into the browser-wide `myIcons` store and appears in a "My icons" section of the library panel for every diagram. When a diagram uses one, a copy is also embedded in that diagram's `userIcons`, so exported files work on other machines.
- **Icon conflicts:** a diagram always renders from its own embedded copy. Opening a file whose embedded icon is missing from My icons offers "Add to My icons"; if My icons already has that id with different content, both are kept (the file's copy gets a new id in My icons) and nothing is overwritten silently.
- **Files:** "Save" downloads `<title>.schloopy.json`; "Open" imports one as a **new** diagram in the list (it never replaces an existing one). Load validates the schema (e.g. with zod) and runs migrations by `schemaVersion`; an invalid file shows an error and changes nothing.
- **Unknown icon ids** (e.g. a figure since removed) render a placeholder box and are kept in the file, never dropped silently.

## 9. Export

- **SVG:** compose one SVG of the whole diagram (or the selection) with figures in their rest pose. Hairline figures are styled through classes and CSS variables, so export must inline computed styles into the cloned SVGs. Static user icons are embedded as `<image>` data URLs.
- **PNG:** rasterise that SVG via canvas at 1×/2×/4×, with a transparent or ground-coloured background.
- Fit-to-content bounds with padding.

## 10. After v1 (shapes decisions now, not built now)

- **Animated HTML viewer export:** a single self-contained `.html` with the viewer and the diagram JSON, so diagrams can be shared alive with no server. Keep the viewer (View mode) separable from the editor to make this cheap.
- Embeddable viewer, share links, collaboration, obstacle-avoiding routing, in-app AI figure generation (the `IconDefinition` contract already allows a fourth adapter).

## 11. Testing

- **Unit (Vitest), `core/`:** projection and inverse round-trips, tile snapping, depth sort, connector routing, history (undo/redo), serialisation round-trip, migrations, schema rejection of bad files.
- **Adapters:** `hairlineKernel` intensity→range mapping matches the bench formula; mount/destroy leaves no listeners or loop registrations behind.
- **End-to-end (Playwright):** place, move, connect, zone, label, undo/redo, save → reload → identical diagram, export produces a non-empty SVG/PNG, View mode lets a figure receive pointer events and Edit mode does not.
- **Performance smoke:** a 200-node fixture; pan/zoom/drag measured with the Performance panel (manual check, recorded in the PR).

## 12. Left to the builder

- Exact tile size in screen pixels at zoom 1, and the calibration values per icon.
- Snapshot vs patch-based history internals (keep the command API stable).
- Visual design of panels and inspector within the stated restraint (monochrome, hairline strokes, one accent).
- Whether to virtualise node mounting (only if the offscreen-sleep check in §5.3 fails).
- Exact keyboard map beyond §6.

## 13. Assumptions to confirm

- Audience: the user and their team first; open-sourcing later is possible (MIT-compatible dependencies only).
- Desktop browsers (latest Chrome, Safari, Firefox) for editing.
