import { memo, useEffect, useMemo, useReducer, useRef, type RefObject } from "react";
import { nodeFootprint, type CommandCtx } from "../core/commands";
import { compareDepth } from "../core/geometry";
import type { DiagramNode } from "../core/model";
import { footprintOf, getIcon, subscribeIcons } from "../icons/registry";
import type { IconDefinition } from "../icons/types";
import { useEditor } from "../store/editorStore";
import { useResolvedTheme } from "../useResolvedTheme";
import { nativeCancelRaf, nativeRaf, setFiguresHeld } from "./figureClock";
import { FigurePlaceholder, NodeFigure } from "./NodeFigure";
import { figureBox, hitDiamond, labelAnchor } from "./nodePlacement";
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
};

const NodeView = memo(function NodeView({ node, icon, theme, stillAll, interactive }: NodeViewProps) {
  const footprint = nodeFootprint(node, ctx);
  const hit = hitDiamond(footprint);
  const box = figureBox(footprint, icon?.calibration ?? PLACEHOLDER_CALIBRATION);
  const anchor = labelAnchor(footprint);
  return (
    <div className="node" data-node-id={node.id} data-icon-id={node.iconId} data-tile={`${node.tile.x},${node.tile.y}`}>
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
          options={{
            intensity: node.intensity,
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

/**
 * Hold the figure clock while the view is being panned or zoomed. Then, once a
 * zoom has settled, drop the per-figure layer hint for one rendered frame so the
 * browser re-rasterises figures at the new scale (Chromium keeps a will-change
 * layer's old raster and goes soft otherwise).
 */
function useFigureFrames(layerRef: RefObject<HTMLDivElement | null>): void {
  const interacting = useEditor((s) => s.interacting);
  const zoom = useEditor((s) => s.view.zoom);
  const rasterZoom = useRef(zoom);

  useEffect(() => {
    setFiguresHeld(PERF_POLICY.pauseDuringInteraction && interacting);
  }, [interacting]);
  useEffect(() => () => setFiguresHeld(false), []);

  useEffect(() => {
    const layer = layerRef.current;
    if (!PERF_POLICY.layerPerFigure || !layer || interacting || zoom === rasterZoom.current) return;
    rasterZoom.current = zoom;
    layer.dataset.reraster = "";
    // The first callback runs before the next frame renders, so wait one more to restore.
    let frame = nativeRaf(() => {
      frame = nativeRaf(() => delete layer.dataset.reraster);
    });
    return () => {
      nativeCancelRaf(frame);
      delete layer.dataset.reraster;
    };
  }, [layerRef, interacting, zoom]);
}

/** Every diagram node in depth order: hit diamond, live figure (or placeholder) and label. */
export function NodeLayer() {
  const nodes = useEditor((s) => s.history.present.nodes);
  const stillAll = useEditor((s) => s.history.present.settings.stillAll);
  const interactive = useEditor((s) => s.mode === "view");
  const theme = useResolvedTheme();
  const layerRef = useRef<HTMLDivElement>(null);
  const [iconsVersion, iconsChanged] = useReducer((n: number) => n + 1, 0);
  useEffect(() => subscribeIcons(iconsChanged), []);
  useFigureFrames(layerRef);

  // iconsVersion is a dependency because footprints and icons come from the registry.
  const ordered = useMemo(
    () =>
      nodes
        .map((node) => ({ node, footprint: nodeFootprint(node, ctx), icon: getIcon(node.iconId) }))
        .sort((a, b) => compareDepth(a.footprint, b.footprint)),
    [nodes, iconsVersion],
  );

  return (
    <div ref={layerRef} className="node-layer" data-layered={PERF_POLICY.layerPerFigure ? "" : undefined}>
      {ordered.map(({ node, icon }) => (
        <NodeView
          key={node.id}
          node={node}
          icon={icon}
          theme={theme}
          stillAll={stillAll}
          interactive={interactive}
        />
      ))}
    </div>
  );
}
