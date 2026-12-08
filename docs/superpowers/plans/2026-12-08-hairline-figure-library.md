# Schloopy Figure Library Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Ship our own animated Hairline figures for common architecture nodes, mounted in the editor through the vendored Hairline kernel, calibrated onto the grid, and shown to the user on one gallery page.

**Architecture:** Figures made by the `hairline-create` skill are single JS files written against the kernel's `HL` global that end with `hairline({...})`. We vendor the kernel unmodified, and a Vite plugin turns each figure file into an ES module without changing its bytes on disk. `hairlineKernelIcon()` adapts each one to the editor's `IconDefinition`. Dev-only pages handle calibration and the gallery.

**Tech Stack:** as the editor core plan; Hairline skills `hairline-create` / `hairline-adopt` (`npx skills add lucasmarkes/hairline`), Node ≥ 20, Playwright (the skill's `look.mjs` installs `playwright-core` itself).

**Spec:** `docs/superpowers/specs/2026-12-08-isometric-diagram-editor-design.md` (§7)

**Depends on:** editor core plan Task 1 (scaffold), Task 5 (`IconDefinition`, registry) and, for Task 3 here, Tasks 7–8 (grid, `figureBox`).

## Global Constraints

- All of the editor core plan's Global Constraints apply.
- Kernel source: `skills/hairline-create/kernel.js` from `github.com/lucasmarkes/hairline` at commit `034f4bf9902c6adcf3cf39d82f85e6010cb4e094`, vendored **byte-for-byte**. Its first line (`/* hairline kernel sha256:346b48bd… */`) stays. Never edit it; to update it, re-vendor at a new pinned commit.
- Figure files in `src/icons/figures/` stay byte-for-byte what the skill produced and validated.
- Every figure obeys the skill's ten rules. In particular, there are **no words, letters or digits inside a figure** (names go in the node label), the stroke is the only highlight, and there are no figure-owned timers or rAF.
- A figure is accepted only when `node <skill>/validate.mjs hairline-<name>.html` passes and `look.mjs` exits 0 and its look sheet has been reviewed against `look.md`.
- Figure ids are `schloopy/<name>`; `pack: "schloopy"`.
- Theme: the kernel and the package share the same CSS (`[data-hairline]`, `data-hairline-theme`, `--hairline-plate|hi|edge|mid|lo|stroke`). Theme the canvas by setting those variables from `tokens.css`, never by per-figure colours.

## Review Focus

1. **Kernel loaded twice or CSS injected twice** (package + kernel both inject Hairline styles). The figures from both sources must look identical side by side in light and dark. → check in Task 3's calibration page.
2. **Figure throws at mount** (a bad figure file). The node shows the placeholder box with the figure id and the rest of the diagram renders. → test in Task 2.
3. **Mount/destroy churn** (scrolling the library, undo/redo of a delete). There must be no leaked frame-loop registrations, tours or listeners. → test in Task 2.
4. **Intensity outside 0–1** in a hand-edited file. It is clamped before mapping to the figure's `range`. → test in Task 2.
5. **Reduced motion.** `play` still walks under `prefers-reduced-motion` only as the kernel allows (springs land at once). The editor must not add motion of its own. → check in Task 5's gallery (an emulated reduced-motion column).

---

### Task 1: Vendor the kernel and load figure files as modules

**Files:**
- Create: `src/icons/vendor/hairline-kernel.js`, `src/icons/vendor/README.md` (source URL, commit, sha line, MIT notice), `vite-plugins/hairlineFigures.ts`, `src/icons/figures/__fixtures__/terrain.js` (the skill's `examples/terrain.js` at the pinned commit, for tests)
- Modify: `vite.config.ts`, `vitest.config.ts`, `THIRD_PARTY_NOTICES.md`
- Test: `vite-plugins/__tests__/hairlineFigures.test.ts`

**Interfaces:**
- Produces:
  - `hairlineFigures(): Plugin` (Vite). When imported, `src/icons/vendor/hairline-kernel.js` gets `\nexport default HL;` appended. Any file in `src/icons/figures/**/*.js` becomes, in order: `import HL from "<kernel>";`, `let __figure;`, `const hairline = (f) => { __figure = f; };`, then the original source unchanged, then `export default __figure;`. Files on disk are never touched.
  - `type KernelFigure = { name: string; means: string; rules: number[]; range: [number, number, number]; tour: [number, number][] | null; mount(ctx: { stage: HTMLElement; svg: SVGSVGElement; read: { textContent: string | null } }, value: number): { set(value: number): void; destroy(): void } }`, exported from `src/icons/adapters/kernelTypes.ts`.

- [ ] **Step 1:** Download the two files at the pinned commit. Check that the kernel's first line matches the sha header above, then write the README and notices.
- [ ] **Step 2: Write a failing test:** importing `__fixtures__/terrain.js` (through the plugin in Vitest) gives a default export with `name === "terrain"`, a 3-element `range` and a `mount` function. Also, the transformed code still contains the original source as one unchanged substring.
- [ ] **Step 3:** `pnpm test vite-plugins` → FAIL. **Step 4:** Implement the plugin and register it in both configs. **Step 5:** Run → PASS.
- [ ] **Step 6:** Commit `feat(icons): vendor Hairline kernel and load figure files as modules`.

### Task 2: Kernel figure adapter

**Files:**
- Create: `src/icons/adapters/hairlineKernel.ts`, `src/icons/schloopyManifest.ts`
- Modify: `src/App.tsx` (register `SCHLOOPY_ICONS`)
- Test: `src/icons/__tests__/hairlineKernel.test.ts`

**Interfaces:**
- Consumes: `IconDefinition`, `IconOptions`, `IconHandle`, `KernelFigure`, `HL` (`inject`, `mk`, `tour`, `LAP`).
- Produces:
  - `intensityToValue(range: [number, number, number], i: number): number`, the bench formula with `i` clamped to [0, 1]: `i ≤ 0.5 ? lo + (i/0.5)(mid − lo) : mid + ((i − 0.5)/0.5)(hi − mid)`, rounded to 3 decimals.
  - `hairlineKernelIcon(meta: { load: () => Promise<{ default: KernelFigure }>; name: string; tags: string[]; footprint?: Size; calibration?: Calibration }): IconDefinition`, with id `schloopy/<figure.name>`. On `mount(host, opts)` it:
    - runs `HL.inject(document)` once per document;
    - sets `data-hairline=<name>`, `role="img"`, `aria-label=opts.label` and `data-hairline-theme=opts.theme`;
    - creates `<svg viewBox="0 0 400 320" aria-hidden="true">` via `HL.mk`;
    - passes a `read` sink that calls `opts.onRead`;
    - calls `figure.mount(ctx, intensityToValue(...))`, and if `play` is on, runs `HL.tour(host, figure.tour ?? HL.LAP)`.
  - `update` maps `intensity` → `set`, `play` → start/stop tour, `theme` → attribute, `label` → `aria-label`. `destroy` stops the tour, calls the figure's `destroy`, removes what it added, and is safe to call twice. If `figure.mount` throws, the error is logged and the host renders the same placeholder as an unknown icon (Task 8 of the core plan).
  - `SCHLOOPY_ICONS: IconDefinition[]` (empty until Task 4 adds entries).

- [ ] **Step 1: Write failing tests (jsdom; stub `IntersectionObserver` and `matchMedia`):**
  - `intensityToValue([0,10,40], 0)` → 0, `(…, .5)` → 10, `(…, .75)` → 25, `(…, 1.7)` → 40 (**Review Focus 4**).
  - Mounting the terrain fixture creates exactly one `svg` in the host, and `destroy()` leaves the host with no children and none of the attributes it added.
  - **Review Focus 3:** 50 mount/destroy cycles leave `HL`'s loop with no registered ticks (spy on `register`'s returned `unregister`, calls balanced).
  - **Review Focus 2:** a fixture figure whose `mount` throws → no exception escapes, and the placeholder is present.
- [ ] **Step 2:** Run → FAIL. **Step 3:** Implement. **Step 4:** Run → PASS.
- [ ] **Step 5:** Commit `feat(icons): mount kernel figures through IconDefinition`.

### Task 3: Calibration page

**Files:**
- Create: `dev/calibrate.html`, `dev/calibrate.tsx`
- Modify: `vite.config.ts` (dev-only input)

**Interfaces:**
- Consumes: `allIcons()`, `figureBox`, `GridLayer`, `worldToScreen`.
- Produces: a page that shows every registered icon (the package's and ours) on the iso grid, one per row with a footprint outline. Selecting an icon gives sliders for `scale`, `dx` and `dy`, number inputs for footprint `w`/`h`, light/dark toggles, and "Copy manifest entry", which copies `{ footprint, calibration }` JSON to the clipboard.

- [ ] **Step 1:** Build the page. Run `pnpm dev`, open `/dev/calibrate.html`, and check that every icon renders and that the sliders move the figure live.
- [ ] **Step 2:** Calibrate the 33 package icons so that each figure's base sits inside its footprint diamond. Write the values into `packageManifest.ts`.
- [ ] **Step 3: Review Focus 1:** with the terrain fixture registered temporarily, compare it beside the package's Terrain in light and dark. Stroke colours and widths must match (inspect the computed styles of one `path` in each). Then remove the fixture registration.
- [ ] **Step 4:** Commit `feat(dev): calibration page; calibrate package icons`.

### Task 4: Author the starter figures

**Files (per figure `<name>`):**
- Create: `library/<name>/` (skill workspace: `<name>.js`, `hairline-<name>.html`, `hairline-<name>-look.png`; committed for review history), `src/icons/figures/<name>.js` (copy of `library/<name>/<name>.js`)
- Modify: `src/icons/schloopyManifest.ts`

- [ ] **Step 1:** Install the skills: `npx skills add lucasmarkes/hairline`, then confirm `/hairline-create` and `/hairline-adopt` are available.
- [ ] **Step 2: Overlap check.** For each starter concept, decide whether a package figure already fits: compute → Cabinet? user/client → Laptop/Phone? internet → Dish/Router? Record the decision in `library/README.md`. Concepts already covered are dropped from the list below (the package icon gets the extra tags instead, in `packageManifest.ts`).
- [ ] **Step 3: For each remaining concept, in this order:** database, message queue, cache, load balancer, object storage, API gateway, serverless function, internet/cloud, compute/server, user/client.
  1. In `library/<name>/`, run `/hairline-create <idea>`. Pick the concept with the strongest rest pose that a reader of an architecture diagram would name correctly with no label.
  2. Run `look.mjs` until it exits 0, then review the sheet against `look.md`.
  3. Run `node validate.mjs hairline-<name>.html`. Expected: PASS.
  4. Copy `<name>.js` to `src/icons/figures/`, and add a manifest entry with `load: () => import("./figures/<name>.js")`, the name and tags (e.g. database: `db, sql, postgres, data`).
  5. Calibrate it on the calibration page and paste the values in.
  6. Commit `feat(library): add <name> figure`.

  If a concept cannot pass after three full create→look rounds, skip it and note why in `library/README.md`. v1 may ship with fewer figures.
- [ ] **Step 4:** `pnpm test && pnpm e2e` → PASS, and the library panel's "Schloopy" section lists every accepted figure.

### Task 5: Gallery for the user's review

**Files:**
- Create: `dev/gallery.html`, `dev/gallery.tsx`
- Modify: `vite.config.ts` (dev-only input; `pnpm build:gallery` builds the gallery alone to `dist-gallery/` as a static page)

**Interfaces:**
- Consumes: `SCHLOOPY_ICONS`.
- Produces: one page with a row per figure. Each row shows the name, the figure's `means` sentence, and four live cells: rest/light, playing/light, rest/dark and playing/dark. A fifth cell runs with `prefers-reduced-motion` emulated through a `data-reduced` flag that calls `HL.setReducedMotion(true)` (**Review Focus 5**). Figures in the gallery answer the pointer.

- [ ] **Step 1:** Build the page, then check every row in Chrome and Safari.
- [ ] **Step 2:** Run `pnpm build:gallery`, then publish the built page for the user (as an artifact if available; otherwise give the local path). Ask the user to mark any figure to redo.
- [ ] **Step 3:** For each figure sent back, rerun Task 4 Step 3 for it with the user's notes (via the skill's "Adjust" step), recalibrate, and commit `fix(library): revise <name> figure`.
- [ ] **Step 4:** Commit `feat(dev): figure gallery for review`.
