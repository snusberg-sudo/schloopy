import { useEffect, useMemo, useReducer, type KeyboardEvent as ReactKeyboardEvent } from "react";
import { moveWaypoint, removeWaypoint } from "../core/commands";
import { worldToScreen, type Tile } from "../core/geometry";
import type { Connector } from "../core/model";
import { routeMidpoint, routeToPathD } from "../core/routing";
import { subscribeIcons } from "../icons/registry";
import { useEditor } from "../store/editorStore";
import "../styles/flow.css";
import { connectorRoute, nodeCentre, startWaypointDrag, useConnectorGesture } from "./connectorTool";
import { ARROW_DELTAS } from "./placement";
import "./ConnectorLayer.css";

/** The invisible path that takes the pointer is this many screen px wide, whatever the zoom. */
const HIT_WIDTH_PX = 12;
/** The waypoint handle's button is this many screen px square, whatever the zoom. */
const HANDLE_PX = 14;
const ARROW = "url(#connector-arrow)";

type Drawn = { connector: Connector; route: Tile[]; d: string };

/** Each connector with its world route and path; waypoints are overridden while one is being dragged. */
function useDrawn(): Drawn[] {
  const diagram = useEditor((s) => s.history.present);
  const drag = useConnectorGesture((s) => s.waypoint);
  const [iconsVersion, iconsChanged] = useReducer((n: number) => n + 1, 0);
  useEffect(() => subscribeIcons(iconsChanged), []);
  // iconsVersion is a dependency because footprints come from the icon registry.
  return useMemo(
    () =>
      diagram.connectors.flatMap((connector) => {
        const waypoints =
          drag?.connectorId === connector.id
            ? connector.waypoints.map((w, i) => (i === drag.index ? drag.tile : w))
            : connector.waypoints;
        const route = connectorRoute(diagram, connector, waypoints);
        return route ? [{ connector, route, d: routeToPathD(route) }] : [];
      }),
    [diagram, drag, iconsVersion],
  );
}

/**
 * Every connector, below the nodes: a halo when selected, the visible path (with its arrowhead and
 * flow class), a wide invisible path that takes the pointer in edit mode, and the label.
 */
export function ConnectorLayer() {
  const drawn = useDrawn();
  const mode = useEditor((s) => s.mode);
  const selection = useEditor((s) => s.selection);
  const zoom = useEditor((s) => s.view.zoom);
  const editing = mode === "edit";
  return (
    <div className="connector-layer">
      <svg className="connector-layer__svg" width="1" height="1" aria-hidden="true">
        <defs>
          <marker
            id="connector-arrow"
            className="connector-arrow"
            viewBox="0 0 10 10"
            refX="10"
            refY="5"
            markerWidth="6"
            markerHeight="6"
            orient="auto-start-reverse"
          >
            <path d="M 0 0 L 10 5 L 0 10 z" />
          </marker>
        </defs>
        {drawn.map(({ connector: c, d }) => {
          const flowing = mode === "view" && c.flow !== "none";
          return (
            <g key={c.id}>
              {editing && selection.includes(c.id) && <path className="connector__halo" data-testid="connector-selection" d={d} />}
              <path
                className={flowing ? `connector flow-${c.flow}` : "connector"}
                data-connector-id={c.id}
                data-style={c.style}
                d={d}
                markerStart={c.flow === "backward" ? ARROW : undefined}
                markerEnd={c.flow === "backward" ? undefined : ARROW}
              />
              {editing && (
                <path className="connector__hit" data-connector-hit={c.id} d={d} strokeWidth={HIT_WIDTH_PX / zoom} />
              )}
            </g>
          );
        })}
      </svg>
      {drawn.map(({ connector: c, route }) => {
        if (!c.label) return null;
        const at = worldToScreen(routeMidpoint(route));
        return (
          <div key={c.id} className="connector__label" title={c.label} style={{ left: at.sx, top: at.sy }}>
            {c.label}
          </div>
        );
      })}
    </div>
  );
}

/** Keyboard on a focused waypoint handle: Delete/Backspace removes it, arrows move it a tile. Nothing else sees these keys. */
function onHandleKey(e: ReactKeyboardEvent<HTMLButtonElement>, connector: Connector, index: number): void {
  const { dispatch } = useEditor.getState();
  if (e.key === "Delete" || e.key === "Backspace") {
    e.preventDefault();
    e.stopPropagation();
    dispatch((d) => removeWaypoint(d, connector.id, index));
  } else if (e.key in ARROW_DELTAS && !e.shiftKey && !e.metaKey && !e.ctrlKey && !e.altKey) {
    e.preventDefault();
    e.stopPropagation();
    const delta = ARROW_DELTAS[e.key];
    const w = connector.waypoints[index];
    dispatch((d) => moveWaypoint(d, connector.id, index, { x: w.x + delta.x, y: w.y + delta.y }));
  }
}

/**
 * Construction marks above the nodes, edit mode only: the dashed preview of a connection being
 * dragged, and the waypoint handles of selected connectors.
 */
export function ConnectorMarks() {
  const mode = useEditor((s) => s.mode);
  const selection = useEditor((s) => s.selection);
  const diagram = useEditor((s) => s.history.present);
  const zoom = useEditor((s) => s.view.zoom);
  const connect = useConnectorGesture((s) => s.connect);
  const drag = useConnectorGesture((s) => s.waypoint);
  if (mode !== "edit") return null;

  let preview: string | null = null;
  if (connect) {
    const route = connect.target
      ? connectorRoute(diagram, { id: "", from: { nodeId: connect.from }, to: { nodeId: connect.target }, waypoints: [], style: "solid", flow: "none" })
      : null;
    const origin = nodeCentre(diagram, connect.from);
    if (route) preview = routeToPathD(route);
    else if (origin) preview = `M ${origin.sx} ${origin.sy} L ${connect.pointer.sx} ${connect.pointer.sy}`;
  }

  const handles = diagram.connectors
    .filter((c) => selection.includes(c.id))
    .flatMap((c) =>
      c.waypoints.map((w, index) => {
        const tile = drag?.connectorId === c.id && drag.index === index ? drag.tile : w;
        const at = worldToScreen({ x: tile.x + 0.5, y: tile.y + 0.5 });
        return (
          <button
            key={`${c.id}:${index}`}
            type="button"
            className="waypoint-handle"
            tabIndex={0}
            data-testid="waypoint-handle"
            aria-label={`Waypoint ${index + 1}`}
            style={{
              left: at.sx,
              top: at.sy,
              width: HANDLE_PX,
              height: HANDLE_PX,
              transform: `translate(-50%, -50%) scale(${1 / zoom})`,
            }}
            onPointerDown={(e) => startWaypointDrag(e, c.id, index)}
            onKeyDown={(e) => onHandleKey(e, c, index)}
          />
        );
      }),
    );

  return (
    <>
      {preview && (
        <svg className="connect-preview" data-testid="connect-preview" data-target={connect?.target ?? ""} width="1" height="1" aria-hidden="true">
          <path d={preview} />
        </svg>
      )}
      {handles}
    </>
  );
}
