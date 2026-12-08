import { memo, useCallback, useEffect, useMemo, useReducer } from "react";
import { nodeFootprint, type CommandCtx } from "../core/commands";
import { compareDepth } from "../core/geometry";
import type { DiagramNode } from "../core/model";
import { footprintOf, getIcon, subscribeIcons } from "../icons/registry";
import type { IconDefinition } from "../icons/types";
import { useEditor } from "../store/editorStore";
import { useResolvedTheme } from "../ui/useResolvedTheme";
import { setFiguresHeld } from "./figureClock";
import { FigurePlaceholder, NodeFigure } from "./NodeFigure";
import { figureBox, hitDiamond, labelAnchor } from "./nodePlacement";
import { useFigureReadouts, useIntensityPreview, useNodePopover } from "./nodeRuntime";
import { PERF_POLICY } from "./perfPolicy";
import "./NodeLayer.css";

// PERF_POLICY.unmountOffscreen and snapshotBelowZoom are off per the perf spike
// (docs/superpowers/notes/2026-12-08-perf-spike.md), so neither fallback is built here.

const ctx: CommandCtx = { footprintOf };
/** Frames a placeholder like a default package figure. */
const PLACEHOLDER_CALIBRATION = { scale: 0.75, dx: 0, dy: 0 };

type NodeViewProps = {
  node: DiagramNode;
  icon: IconDefinition | undefined;
  theme: "light" | "dark";
  stillAll: boolean;
  interactive: boolean;
  selected: boolean;
  intensityOverride?: number;
};

const NodeView = memo(function NodeView({
  node,
  icon,
  theme,
  stillAll,
  interactive,
  selected,
  intensityOverride,
}: NodeViewProps) {
  const footprint = nodeFootprint(node, ctx);
  const hit = hitDiamond(footprint);
  const box = figureBox(footprint, icon?.calibration ?? PLACEHOLDER_CALIBRATION);
  const anchor = labelAnchor(footprint);
  const onRead = useCallback((text: string) => useFigureReadouts.getState().setReadout(node.id, text), [node.id]);

  useEffect(() => () => useFigureReadouts.getState().clearReadout(node.id), [node.id]);

  return (
    <div
      className="node"
      data-node-id={node.id}
      data-icon-id={node.iconId}
      data-tile={`${node.tile.x},${node.tile.y}`}
      data-selected={selected ? "true" : undefined}
      onClick={interactive ? () => useNodePopover.getState().open(node.id) : undefined}
      onKeyDown={
        interactive
          ? (e) => {
              if (e.key === "Enter") useNodePopover.getState().open(node.id);
            }
          : undefined
      }
    >
      <svg
        className="node__hit"
        data-hit=""
        aria-hidden="true"
        style={{ left: hit.left, top: hit.top, width: hit.width, height: hit.height }}
        viewBox={`0 0 ${hit.width} ${hit.height}`}
      >
        <polygon points={hit.points} />
      </svg>
      {icon ? (
        <NodeFigure
          icon={icon}
          box={box}
          onRead={onRead}
          options={{
            intensity: intensityOverride ?? node.intensity,
            play: node.play && !stillAll,
            theme,
            label: node.label || icon.name,
            interactive,
          }}
        />
      ) : (
        <FigurePlaceholder iconId={node.iconId} box={box} />
      )}
      {node.label ? (
        <div className="node__label" title={node.label} style={{ left: anchor.sx, top: anchor.sy }}>
          {node.label}
        </div>
      ) : null}
    </div>
  );
});

/** Hold the figure clock while the view is being panned or zoomed; release on unmount. */
function useFigureHold(): void {
  const interacting = useEditor((s) => s.interacting);
  useEffect(() => {
    setFiguresHeld(PERF_POLICY.pauseDuringInteraction && interacting);
  }, [interacting]);
  useEffect(() => () => setFiguresHeld(false), []);
}

/** Whether figure hosts get their own layer now. A boolean selector, so this re-renders only at threshold crossings. */
const useLayered = (): boolean =>
  useEditor((s) => PERF_POLICY.layerPerFigure && s.view.zoom <= PERF_POLICY.layerMaxZoom);

/** Every diagram node in depth order: hit diamond, live figure (or placeholder) and label. */
export function NodeLayer() {
  const nodes = useEditor((s) => s.history.present.nodes);
  const stillAll = useEditor((s) => s.history.present.settings.stillAll);
  const interactive = useEditor((s) => s.mode === "view");
  const selection = useEditor((s) => s.selection);
  const intensityPreview = useIntensityPreview((s) => s.preview);
  const editing = !interactive;
  const theme = useResolvedTheme();
  const [iconsVersion, iconsChanged] = useReducer((n: number) => n + 1, 0);
  useEffect(() => subscribeIcons(iconsChanged), []);
  const layered = useLayered();
  useFigureHold();

  // iconsVersion is a dependency because footprints and icons come from the registry.
  const ordered = useMemo(
    () =>
      nodes
        .map((node) => ({ node, footprint: nodeFootprint(node, ctx), icon: getIcon(node.iconId) }))
        .sort((a, b) => compareDepth(a.footprint, b.footprint)),
    [nodes, iconsVersion],
  );

  return (
    <div className="node-layer" data-layered={layered ? "" : undefined}>
      {ordered.map(({ node, icon }) => (
        <NodeView
          key={node.id}
          node={node}
          icon={icon}
          theme={theme}
          stillAll={stillAll}
          interactive={interactive}
          selected={editing && selection.includes(node.id)}
          intensityOverride={intensityPreview?.nodeId === node.id ? intensityPreview.intensity : undefined}
        />
      ))}
    </div>
  );
}
