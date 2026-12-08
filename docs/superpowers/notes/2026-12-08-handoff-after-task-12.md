# Handoff: editor core, paused after Task 12

Date: 2026-12-08. Branch: `feat/editor-core` (local only; nothing pushed or merged).

Work stopped at the user's request after Task 12 of the editor-core plan. Task 13 has not been started. Nothing is half-done in the working tree.

## Where things are

| | Path |
|---|---|
| Spec (the authority) | `docs/superpowers/specs/2026-12-08-isometric-diagram-editor-design.md` |
| Plan being executed | `docs/superpowers/plans/2026-12-08-editor-core.md` (Tasks 1–19) |
| Companion plan (run after the editor core) | `docs/superpowers/plans/2026-12-08-hairline-figure-library.md` (Tasks 1–5) |
| UI direction (binding for UI code) | `docs/design/ui-direction.md` |
| Perf spike notes | `docs/superpowers/notes/2026-12-08-perf-spike.md`. The "Decisions" section (a)–(f) is authoritative; the older "Decision" section above it is stale. |
| Execution ledger, briefs, reports, review diffs | `.superpowers/sdd/2026-12-08-editor-core/` (git-ignored). `progress.md` is the ledger and holds every ruling, deferred minor and completion line. |

The ledger is the recovery map. If anything below disagrees with it, trust the ledger and `git log`.

## Done: Tasks 1–12

| Task | What | Commits |
|---|---|---|
| 1 | Scaffold (Vite 8, React 19, TS strict, Vitest, Playwright, tokens, fonts) | 868d4c8 |
| 2 | Projection, diagram model, zod schema loader, depth order | fd01bd3, 82a9387 |
| 3 | Editing commands and undo history (cap 200) | ecd2c77, 1c0f5d3 |
| 4 | Grid-orthogonal connector routing | b34f8d4 |
| 5 | Icon contract, registry, Hairline package adapter | 5ba8641 |
| 6 | Performance spike (decided the perf policy) | beeb051, 4a859ff |
| 7 | Store, pan/zoom viewport, iso grid | 9ba39a5 |
| 8 | Nodes with live Hairline figures; figure clock; zoom-gated layers | c8ee4c1, 6931c36 |
| 9 | Dev port move; library panel and drag-to-place | 7d331d5, 96af81a |
| 10 | Selection, marquee, drag-move with snapping | 7c203bd, 6b910a5 |
| 11 | Keyboard shortcuts that respect text fields | 815dadc |
| 12 | Connectors: connect tool, waypoints, arrowheads, flow styling | 3d3e0a1 |

Every task passed a spec and quality review with no open Critical or Important findings. Task 12's review was clean too; its minor findings are in the ledger under "Deferred minors T12".

## Rulings a new session must know

- **npm, not pnpm.** pnpm isn't installed; scripts keep the plan's names. The DOM-safe node type is `DiagramNode`.
- **Dev and e2e server: `http://127.0.0.1:5317`, strictPort.** Another project's dev server holds `[::1]:5173`. Never kill it.
- **Performance (Approach A kept).** One transformed `world` element holds everything. `src/canvas/perfPolicy.ts` is the single source:
  `{ pauseDuringInteraction: true, unmountOffscreen: false, snapshotBelowZoom: null, layerPerFigure: true, layerMaxZoom: 1.5 }`.
  - Figure hosts get `will-change: transform` only while zoom ≤ 1.5, in every engine. There is no UA sniffing. Chromium figures are slightly soft between 1× and 1.5×; that cost is accepted.
  - During pan, wheel bursts, drags and marquee, `src/canvas/figureClock.ts` holds the global rAF. The app's own rAF loops must use the exported `nativeRaf`/`nativeCancelRaf`.
  - `play = node.play && !settings.stillAll`. `play: false` doesn't stop the Phosphor/Slow package figures.
- **Snapping is round-based.** Placement uses `round(world − size/2)` so the pointer sits at the footprint centre. Move deltas round the same way.
- **Store `dispatch(fn)`.** A command returning null is refused. Returning the same reference adds no history entry. `interacting` clears 150 ms after the last wheel event.
- **Undo/redo and model shortcuts are disabled in view mode** and while a drag or marquee is live.
- **Task 12:** Cmd/Ctrl+A selects connectors too. The store prunes selection ids that vanish after any diagram change. Connectors aren't marquee-selected. Waypoint handles are focusable "Waypoint N" buttons. Delete on a handle removes only that waypoint.
- **Dev hook:** `window.__schloopy = { load(json), getDiagram(), setMode(mode) }`, dev builds only. e2e uses it. `setMode` exists until Task 13/14 adds the mode toggle.

## Carried into later tasks (must be done there)

- **Task 13 (zones and text labels):**
  - Extract one shared ghost-diamond component/CSS (DropGhost and SelectionOverlay duplicate it).
  - Make SelectionOverlay subscribe to the icon registry and list only selected items.
  - Register zone and text kinds in `src/canvas/canvasItems.ts`.
- **Task 14 (inspector, toolbar, modes, theme):**
  - Replace the panel's hard-coded `top: 48px` with the real toolbar offset.
  - Add the Review Focus 1 e2e (shortcuts ignored while typing in a real Inspector field).
  - Add the view-mode panel slide-out and the connector-flow e2e in view mode.
  - Add the mode toggle that replaces `__schloopy.setMode` in tests.
  - After a waypoint is deleted from the keyboard, focus drops to the page body, so a second Delete removes the whole connector. Move focus to the neighbouring handle or the canvas.
  - Give connectors a keyboard route to selection; today only a click or Cmd+A selects them.
- **Task 19 (whole-app verification):**
  - Re-check WebKit pan at about 1.5× on a real laptop. The margin there is thin: 56–61 fps measured headed on this Mac.
  - Check Safari's dragleave with a null relatedTarget by hand.
  - Take screenshots of node labels and the failed-figure placeholder in both themes.

Deferred minor findings from each task review are listed in the ledger under "Deferred minors T<N>". They are for the final whole-branch review, not blockers.

## How to resume

1. Read this file, then `progress.md` in the workspace above, then run `git log --oneline`.
2. Continue with the superpowers `subagent-driven-development` skill on `docs/superpowers/plans/2026-12-08-editor-core.md`, starting at **Task 13**. The skill's `scripts/task-brief <plan> 13` extracts the brief. `scripts/review-package <plan> <BASE> HEAD` builds the reviewer's diff.
3. Models used so far:
   - implementers: sonnet; opus for the Task 6 perf spike, and the plan names opus for Task 18 export;
   - task reviewers: sonnet;
   - the final whole-branch review should run on opus.
4. Remaining tasks: 13 zones and text labels; 14 inspector, toolbar, modes and theme; 15 browser storage and autosave; 16 save/open files; 17 user SVG icons and "My icons"; 18 export SVG/PNG; 19 whole-app verification. Then the final review and the branch-finishing step. Merging or pushing needs the user's go-ahead.
5. Then the figure-library plan. Its Task 4 installs the Hairline authoring skills with `npx skills add lucasmarkes/hairline`. That downloads third-party skills into the environment, so ask the user before running it.

## Verification state

Re-run by the controller at 3d3e0a1: typecheck clean, 249/249 unit tests, 153/153 e2e across Chromium, WebKit and Firefox.

Commands: `npm run typecheck`, `npm test`, `npm run e2e` (Chromium, WebKit, Firefox; starts Vite on 5317).

## Known noise

- During e2e, Vite relays `Could not load @lucasmarkes/hairline TypeError: Importing a module script failed` from the browser on first load. That message wording is WebKit's. All tests pass. It is probably the dependency optimiser reloading the page; adding the package to `optimizeDeps.include` in `vite.config.ts` is the likely fix. It hasn't been traced yet; worth a look before the final review.
