# Handoff: editor core, paused mid-Task 14 (Fix Round 1 ready for re-review)

Date: 2026-12-08. Branch: `feat/editor-core` (pushed to `origin/feat/editor-core`, branched from `main` at `667cfbb`).

Work paused at the user's request so Task 14 can be finished at home. Nothing is uncommitted in the working tree.

> **Important for switching machines:** `.superpowers/sdd/2026-12-08-editor-core/` is git-ignored and will not exist on another machine. Everything needed from the ledger for Tasks 13–14 is carried below; earlier tasks (1–12) are already captured in `docs/superpowers/notes/2026-12-08-handoff-after-task-12.md`.

## Where things are

| | Path |
|---|---|
| Spec (the authority) | `docs/superpowers/specs/2026-12-08-isometric-diagram-editor-design.md` |
| Plan being executed | `docs/superpowers/plans/2026-12-08-editor-core.md` (Tasks 1–19) |
| Companion plan (run after editor core) | `docs/superpowers/plans/2026-12-08-hairline-figure-library.md` (Tasks 1–5) |
| UI direction (binding for UI code) | `docs/design/ui-direction.md` |
| Prior handoff (Tasks 1–12 & core rulings) | `docs/superpowers/notes/2026-12-08-handoff-after-task-12.md` |
| Perf spike notes | `docs/superpowers/notes/2026-12-08-perf-spike.md` ("Decisions" (a)–(f) is authoritative) |

## Status by task

- **Tasks 1–12:** Complete on `main` through `3d3e0a1` (followed by Task 12 handoff `ea27c56` and MIT license `667cfbb`).
- **Task 13 (zones and text labels):** **Complete** (`50b565c`, spec ✅, quality Approved, 0 Critical/Important; 266/266 unit, 180/180 e2e across Chromium/WebKit/Firefox).
- **Task 14 (inspector, toolbar, modes, theme):** **Implemented + Fix Round 1 committed; awaiting e2e confirmation + scoped re-review.**
  - `60183c2` `feat(ui): inspector, toolbar, view mode and theming` — full implementation (288/288 unit, 198/198 e2e across Chromium/WebKit/Firefox, clean build).
  - Task 14 review found **2 Important** interaction bugs (0 Critical):
    1. **Inspector blur-commit drops edits when clicking another canvas item** (`src/ui/Inspector.tsx`, `src/canvas/useCanvasPointer.ts`): `pointerdown` changed `selection` synchronously before `blur`, unmounting `DraftInput`/`DraftTextarea` via `key={selected.item.id}` and discarding unsaved label/description edits.
    2. **Arrow keys in Toolbar dropdown menus leaked to canvas shortcuts** (`src/ui/Toolbar.tsx`, `src/ui/useShortcuts.ts`): `DropdownMenu`'s `onMenuKeyDown` called `e.preventDefault()` without `e.stopPropagation()`, so `ArrowUp`/`ArrowDown` in the Theme menu moved selected canvas nodes in Edit mode.
  - `4ee452b` `fix(ui): commit Inspector drafts on unmount and isolate menu keys` — Fix Round 1 addressing both findings + 3 new unit tests (`Inspector.test.tsx`, `Toolbar.test.tsx`, `useShortcuts.test.tsx`). Verified clean with `npm run typecheck` and `npm test` (**291/291 unit tests passing**). Playwright e2e (`npm run e2e`) and the **scoped re-review** of `60183c2..4ee452b` were paused before running.

## New rulings from Tasks 13–14

(All Task 1–12 rulings in `2026-12-08-handoff-after-task-12.md` still apply: `npm` not `pnpm`, dev/e2e port `http://127.0.0.1:5317` strictPort, `PERF_POLICY`, `figureClock`, round-based snapping, view-mode shortcut guards.)

- **Task 13:**
  - Zone `from`/`to` are half-open tile bounds (`width = to.x - from.x >= 1`, `height = to.y - from.y >= 1`); drag/resize corners snap via `Math.round(world)` so dragging `(0,0)→(4,3)` produces `data-from="0,0" data-to="4,3"`.
  - Text tool click places a `TextLabel` at `snapToTile(world)` via `addText(d, tile, "")` and focuses an inline `<input>` immediately (Enter commits, blur with empty trimmed text deletes it, Escape cancels/blurs; double-clicking an existing text label edits it inline).
  - Layer order inside `<Viewport>`: `ZoneLayer` → `ConnectorLayer` → `NodeLayer` → `TextLayer` → overlays (`SelectionOverlay`, `ConnectorMarks`, `ZoneMarks`, `DropGhost`).
  - Shared `FootprintDiamond` (`src/canvas/FootprintDiamond.tsx`) unified `DropGhost`, `SelectionOverlay`, and `ZoneMarks`; `SelectionOverlay` subscribes to the icon registry and computes footprints only for selected/moving IDs; `zone` and `text` are registered in `src/canvas/canvasItems.ts`.
- **Task 14:**
  - Moved `src/useResolvedTheme.ts` to `src/ui/useResolvedTheme.ts`.
  - Toolbar dropdown menus and `NodePopover` are built with accessible native React + ARIA + keyboard handling (no extra npm packages installed).
  - `src/canvas/nodeRuntime.ts` holds ephemeral runtime state (`useFigureReadouts`, `useIntensityPreview`, `useNodePopover`) outside the undoable diagram store; `NodeFigure` wires `onRead` via a ref so figures never remount when callbacks change.
  - `window.__schloopy.setMode` is kept backward-compatible in `src/devHook.ts` for earlier e2e specs; `e2e/inspector-modes.spec.ts` drives the real Edit/View toolbar toggle.
  - All 6 carried-over Task 14 items are implemented in `60183c2`: `--toolbar-height` token replacing hard-coded `48px`, Review Focus 1 e2e (shortcuts ignored while typing in real Inspector fields), View-mode panel slide-out + connector-flow e2e, real Edit/View toggle, keyboard waypoint-deletion focus recovery (`useLayoutEffect` moving focus to neighbouring handle or connector focus target), and keyboard route to selecting connectors in Edit mode.

## Deferred minors (for the final whole-branch review)

- **Task 13:**
  - `src/canvas/TextLayer.tsx`: stale `editingId` if an edited text label is removed externally while editing; programmatic `setMode("view")` mid-edit can unmount an empty newly placed `TextLabel` before blur deletes it.
  - `src/canvas/zoneTool.ts` / `ZoneLayer.tsx`: module-level `stopZoneResize` lacks unmount / mode-switch cleanup; `end()` in `startZoneResize` and `useZoneTool` lacks a `mode === "edit"` guard.
  - `e2e/zones-text.spec.ts`: two test names slightly overstate assertions (marquee is unit-tested in `canvasItems.test.ts`; view-mode text double-click isn't asserted in e2e).
  - `SelectionOverlay.tsx`: `movingItems` `useMemo` deps include full `gesture` instead of `gesture.ids`.
  - `trackPointer` (`zoneTool.ts`) and `isTextDoubleClick` (`TextLayer.tsx`) duplicate `connectorTool.ts` helpers.
- **Task 14:**
  - `src/ui/Toolbar.tsx`: inline `onOpenChange` prop can re-run `DropdownMenu`'s focus effect if `Toolbar` re-renders while open; selecting a Theme menu item drops focus to `document.body` instead of returning focus to the Theme trigger.
  - `src/ui/Inspector.tsx` / `Toolbar.tsx`: duplicated draft-input pattern across `DraftInput`, `DraftTextarea`, `TitleField`; whitespace-only no-op commits leave untrimmed whitespace visible until re-selected.
  - `src/canvas/ConnectorLayer.tsx`: `.connector__focus-target` omits `onClick` (only handles `Enter`/`Space`); `[data-testid="canvas"]` fallback focus target has no `tabIndex`.
  - `e2e/inspector-modes.spec.ts`: Review Focus 1 e2e verifies nodes are untouched; could also assert the resulting `labelInput`/`descInput` text values directly.

(See `2026-12-08-handoff-after-task-12.md` for Task 19 reminders: re-check WebKit pan at ~1.5×, Safari dragleave with null `relatedTarget`, node-label & placeholder screenshots in both themes, and the known WebKit Vite `Could not load @lucasmarkes/hairline` e2e console noise.)

## How to resume at home

1. Pull `feat/editor-core` (`git fetch origin && git checkout feat/editor-core`).
2. **Finish Task 14 (Fix Round 1):**
   - Run `npm run e2e` (or `npx playwright test e2e/inspector-modes.spec.ts` then full `npm run e2e`) to verify `4ee452b` passes across Chromium, WebKit, and Firefox.
   - Run a **scoped re-review** of `60183c2..4ee452b` (`scripts/review-package docs/superpowers/plans/2026-12-08-editor-core.md 60183c2 4ee452b` + `re-review-prompt.md`) checking that both Important findings above are `ADDRESSED` with no new breakage.
   - Once clean, mark Task 14 complete.
3. **Continue `subagent-driven-development` on `docs/superpowers/plans/2026-12-08-editor-core.md`:**
   - **Task 15:** Browser storage and autosave (IndexedDB, Review Focus 2 banner + Review Focus 3 two-tab conflict; wires Toolbar's `☰` Diagrams button to `DiagramList`).
   - **Task 16:** Save/open `.schloopy.json` files (fills Toolbar `File` menu).
   - **Task 17:** User SVG icons and "My icons" (Review Focus 4 hostile/oversized SVG; hooks drop path to embed user icons).
   - **Task 18:** Export SVG/PNG (dispatch on top-tier model per plan).
   - **Task 19:** Whole-app verification (including the carried-over checks above).
   - **Final whole-branch review** (top-tier model, reviewing all deferred minors across Tasks 1–19), then branch-finishing step (ask before merging to `main`).
4. Pause before starting the companion `docs/superpowers/plans/2026-12-08-hairline-figure-library.md` plan (and ask before its Task 4 runs `npx skills add lucasmarkes/hairline`).

## Verification state at pause

- Commit `4ee452b` on `feat/editor-core`: `npm run typecheck` clean (0 errors), `npm test` **291/291** passing (29 files).
- Last full e2e run was at `60183c2`: **198/198** passing across Chromium, WebKit, and Firefox (`npm run build` clean).
- Commands: `npm run typecheck`, `npm test`, `npm run e2e`, `npm run build`.
