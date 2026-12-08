# Schloopy UI Direction

Binding for every task that writes UI (CSS, React components, dev pages). Tokens follow a three-layer structure: primitive → semantic → component. Components use semantic or component tokens only, never raw hex.

## Brief

- **Subject:** an isometric drawing board for software architecture.
- **Audience:** engineers sketching systems for design docs, reviews and onboarding.
- **Primary job:** lay out a system quickly, and let the live Hairline figures carry the diagram.

## Concept: the drafting table

The canvas is a sheet of white drafting film under a faint isometric grid. The interface is the set of instruments laid around it: thin, quiet and precise. The figures are the one memorable thing on screen; everything else recedes.

**The one bold move:** an accent colour taken from drafting, **non-photo blue**, the pencil draughtsmen use for construction lines. It appears **only on the canvas, and only for construction marks**: the selection footprint, marquee, drop ghost, connector preview, waypoint and resize handles, and the active zone outline. Panels and controls never use the accent; they stay ink-on-ground, as Hairline's own controls do.

## Tokens

### Primitive

| Token | Light | Token | Dark |
|---|---|---|---|
| `--gray-0` | `#ffffff` | `--night-0` | `#08090a` |
| `--gray-50` | `#f6f6f8` | `--night-100` | `#141518` |
| `--gray-200` | `#e0e0e4` | `--night-200` | `#29292d` |
| `--gray-300` | `#c3c3c9` | `--night-300` | `#3e3e44` |
| `--gray-400` | `#a4a4ac` | `--night-400` | `#5b5d64` |
| `--gray-600` | `#6f6f78` | `--night-600` | `#8a8c95` |
| `--gray-900` | `#232327` | `--night-900` | `#d0d6e0` |
| `--pencil-600` | `#2c86b8` | `--pencil-300` | `#6cc3ea` |
| `--red-600` | `#c2412d` | `--red-300` | `#f07a62` |

The grays are Hairline's own palette, so the chrome and the figures agree.

### Semantic (switch per theme on `:root[data-theme]`)

| Token | Light | Dark | Use |
|---|---|---|---|
| `--ground` | gray-0 | night-0 | canvas and panel background (= `--hairline-plate`) |
| `--surface-sunken` | gray-50 | night-100 | inputs, hover fills |
| `--ink` | gray-900 | night-900 | text, connectors, pressed controls |
| `--muted` | gray-600 | night-600 | secondary text, zone outlines |
| `--line` | gray-200 | night-200 | borders, grid |
| `--line-strong` | gray-300 | night-300 | input borders, dividers that must read |
| `--accent` | pencil-600 | pencil-300 | canvas construction marks only |
| `--danger` | red-600 | red-300 | refused drop ghost, destructive confirm |
| `--focus-ring` | `var(--ink)` | `var(--ink)` | 1.5px outline, 2px offset |

Map Hairline's variables: `--hairline-plate: var(--ground)`, `--hairline-hi: var(--ink)`, `--hairline-edge: gray-400 / night-400`, `--hairline-mid: gray-300 / night-300`, `--hairline-lo: gray-200 / night-200`.

### Component

- `--grid-line: var(--line)`, 1px, with `vector-effect: non-scaling-stroke`.
- `--connector-stroke: var(--ink)`, `--connector-width: 1.5px`.
- `--selection-stroke: var(--accent)`, 1.5px. `--ghost-ok: var(--accent)`, `--ghost-bad: var(--danger)`: both are outline plus a 10% fill.
- `--zone-outline: var(--muted)` (dashed 4 4). `--zone-fill-neutral: color-mix(in srgb, var(--ink) 4%, var(--ground))`. `--zone-fill-accent: color-mix(in srgb, var(--accent) 7%, var(--ground))`.
- `--node-label: var(--ink)`, Plex Sans Condensed 13px/500, 24ch max, ellipsis.
- `--panel-bg: var(--ground)`, `--panel-border: 1px solid var(--line)`, `--panel-radius: 12px`, `--panel-width-left: 248px`, `--panel-width-right: 272px`.
- `--control-radius: 6px`, `--control-height: 32px` (the minimum hit target).
- `--shadow-pop: 0 8px 24px color-mix(in srgb, var(--ink) 12%, transparent)`, **only** for menus, popovers and dialogs. Panels have no shadow; their border separates them.

### Scale

- Space (4px base): `--space-1`…`--space-8` = 4, 8, 12, 16, 20, 24, 32, 40.
- Type: 11 / 12 / 13 (base) / 15 / 18. Line-height 1.45 for UI text.
- Canvas text label sizes: s 13, m 16, l 22 (canvas px).
- Motion: `--ease: cubic-bezier(.32,.72,0,1)` (Hairline's discrete clock), `--dur-fast: 120ms`, `--dur-panel: 180ms`. Under `prefers-reduced-motion` every duration is 0.

## Typography

- **IBM Plex Sans** for all UI, and **IBM Plex Sans Condensed** for canvas text (node, zone and free labels): narrow, so labels fit under a 2×2 figure. Both are self-hosted via `@fontsource/ibm-plex-sans` and `@fontsource/ibm-plex-sans-condensed` (OFL), weights 400 and 500 only.
- Numbers that change (zoom %, intensity) use `font-variant-numeric: tabular-nums`.
- No monospace anywhere in the chrome.

## Layout

```
┌───────────────────────────────────────────────────────────────────┐
│ ☰  Untitled diagram     ▸ ◇ ⬚ T   ↶ ↷     Edit | View   ◐   File ▾  │  toolbar, floating, 48px tall
├──────────┐                                             ┌──────────┤
│ Search   │                                             │ Inspector│
│ Hairline │            canvas, full-bleed               │ (only    │
│ Schloopy │            (iso grid on --ground)           │  with a  │
│ My icons │                                             │ selection│
│          │                                       ─ 100% + │       │
└──────────┘                                             └──────────┘
```

- The canvas fills the window. Toolbar and panels float over it, inset 12px from the edges, so the drawing feels unbounded.
- Everything is left-aligned. Panel sections are separated by spacing and a sentence-case heading at 12px/500 `--muted`, not by boxes inside boxes.
- The Inspector appears only when something is selected; with nothing selected the right side is canvas.
- **View mode** is the single orchestrated transition: the panels slide out (`--dur-panel`, `--ease`), and the toolbar shrinks to title, Edit|View and theme. Nothing else animates on its own.
- Zoom control: bottom-right, `− 100% +`; clicking the percentage resets to 100%.

## Control states

| | Default | Hover | Pressed / on | Disabled | Focus |
|---|---|---|---|---|---|
| Button (ghost) | transparent bg, ink text, no border | `--surface-sunken` bg | `--ink` bg, `--ground` text | `--muted` text, no hover | `--focus-ring` |
| Button (outline) | transparent, `--line-strong` border | `--surface-sunken` | ink bg, ground text | muted text, `--line` border | `--focus-ring` |
| Input | `--surface-sunken` bg, `--line-strong` border | — | border `--ink` while focused | muted | `--focus-ring` |
| Tool button | as ghost; the active tool shows the pressed state | | | | |

Destructive confirms (delete diagram) use an outline button with `--danger` text, never a filled red block.

## Copy

- Sentence case everywhere. Plain verbs that say what happens: "Save to file", "Open file…", "Export image", "Import SVG", "New diagram", "Delete diagram".
- One name per action across the whole flow: "Save to file" produces the toast "Saved to <filename>".
- Empty canvas: "Drag an icon from the library to start." Empty search: "No icons match “<query>”. Try a shorter word."
- Errors say what happened and what to do; they never apologise. Use the exact strings the plan gives.

## Avoid

All-caps labels; monospace data labels; middle-dot meta strings ("A · B"); "→" in buttons; gradients; card grids with identical shadows; the accent on chrome; any motion that isn't answering an action (apart from Hairline figures and connector flows, which are the product).

## Quality floor

Visible keyboard focus everywhere; all controls reachable by keyboard; WCAG AA contrast for text (`--muted` on `--ground` passes in both themes); reduced motion respected; works from a 1024px-wide window up.
