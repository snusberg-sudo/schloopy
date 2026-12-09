import { useEffect } from "react";
import { figureBox } from "../canvas/nodePlacement";
import { useFigureReadouts, useNodePopover } from "../canvas/nodeRuntime";
import { nodeFootprint } from "../core/commands";
import { diagramCommandCtx, resolveDiagramIcon } from "../icons/myIcons";
import { useEditor } from "../store/editorStore";
import "./NodePopover.css";

const PLACEHOLDER_CALIBRATION = { scale: 0.75, dx: 0, dy: 0 };

const POPOVER_WIDTH = 264;
const POPOVER_EST_HEIGHT = 160;
const EDGE_MARGIN = 12;
const TOOLBAR_CLEARANCE = 72;
const ANCHOR_GAP = 12;

const clamp = (n: number, lo: number, hi: number) => Math.min(Math.max(lo, hi), Math.max(lo, n));

/**
 * View-mode popover anchored near the clicked node: shows its label, description
 * and live Hairline figure read-out (`onRead` text).
 */
export function NodePopover() {
  const mode = useEditor((s) => s.mode);
  const view = useEditor((s) => s.view);
  const diagram = useEditor((s) => s.history.present);
  const nodeId = useNodePopover((s) => s.nodeId);
  const close = useNodePopover((s) => s.close);
  const readout = useFigureReadouts((s) => (nodeId ? s.readouts[nodeId] : undefined));

  const node = mode === "view" && nodeId ? diagram.nodes.find((n) => n.id === nodeId) : undefined;

  useEffect(() => {
    if (mode !== "view" && nodeId !== null) close();
  }, [mode, nodeId, close]);

  useEffect(() => {
    if (!node) return;
    const onPointerDown = (e: PointerEvent) => {
      if (e.target instanceof Element) {
        if (e.target.closest("[data-node-popover]") || e.target.closest("[data-node-id]")) return;
      }
      close();
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        close();
      }
    };
    document.addEventListener("pointerdown", onPointerDown);
    window.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [node, close]);

  if (!node) return null;

  const icon = resolveDiagramIcon(diagram, node.iconId);
  const title = node.label || icon?.name || node.iconId;
  const box = figureBox(nodeFootprint(node, diagramCommandCtx(diagram)), icon?.calibration ?? PLACEHOLDER_CALIBRATION);

  const vw = typeof window !== "undefined" ? window.innerWidth : 1280;
  const vh = typeof window !== "undefined" ? window.innerHeight : 720;

  const rightCandidate = (box.left + box.width) * view.zoom + view.panX + ANCHOR_GAP;
  const leftCandidate = box.left * view.zoom + view.panX - POPOVER_WIDTH - ANCHOR_GAP;
  const preferredLeft = rightCandidate + POPOVER_WIDTH <= vw - EDGE_MARGIN ? rightCandidate : leftCandidate;
  const left = clamp(preferredLeft, EDGE_MARGIN, vw - POPOVER_WIDTH - EDGE_MARGIN);
  const top = clamp(box.top * view.zoom + view.panY, TOOLBAR_CLEARANCE, vh - POPOVER_EST_HEIGHT - EDGE_MARGIN);

  return (
    <div
      className="node-popover"
      role="dialog"
      aria-label={title}
      data-testid="node-popover"
      data-node-popover=""
      style={{ left, top, width: POPOVER_WIDTH }}
    >
      <div className="node-popover__header">
        <h3 className="node-popover__title">{title}</h3>
        <button type="button" className="node-popover__close" aria-label="Close" onClick={close}>
          ×
        </button>
      </div>
      {node.description ? <p className="node-popover__description">{node.description}</p> : null}
      {readout ? (
        <p className="node-popover__readout" aria-live="polite" data-testid="node-popover-readout">
          {readout}
        </p>
      ) : null}
    </div>
  );
}
