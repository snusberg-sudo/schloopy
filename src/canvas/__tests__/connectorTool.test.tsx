import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createDiagram, type Connector } from "../../core/model";
import { useShortcuts } from "../../ui/useShortcuts";
import { useEditor } from "../../store/editorStore";
import { ConnectorLayer } from "../ConnectorLayer";
import { isConnectorDoubleClick, useConnectorGesture } from "../connectorTool";
import { NodeLayer } from "../NodeLayer";
import { Viewport } from "../Viewport";

const node = (id: string, x: number, y = 0) => ({ id, iconId: "x/y", tile: { x, y }, intensity: 0.5, play: false });
// Unknown icons are 2x2. With no pan or zoom: a's centre is at canvas (0, 64), b's at (256, 192) and c's (tile 4,4) at (0, 320).
// The a-b connector runs (2,1) -> (4,1) in tiles, i.e. (64,96) -> (192,160) on screen; its midpoint is tile (3,1) = (128, 128).
const MID = { x: 128, y: 128 };
const editor = () => useEditor.getState();
const connectors = () => editor().history.present.connectors;

function Host() {
  useShortcuts();
  return (
    <Viewport>
      <ConnectorLayer />
      <NodeLayer />
    </Viewport>
  );
}

const load = (extra: Partial<Connector>[] = []) => {
  editor().loadDiagram({
    ...createDiagram("Test"),
    nodes: [node("a", 0), node("b", 4), node("c", 4, 4)],
    connectors: extra.map((c, i) => ({
      id: `k${i}`,
      from: { nodeId: "a" },
      to: { nodeId: "b" },
      waypoints: [],
      style: "solid" as const,
      flow: "none" as const,
      ...c,
    })),
  });
};

beforeEach(() => {
  // The double-click pairing is module state: a press elsewhere forgets the last one.
  isConnectorDoubleClick(null, { timeStamp: 0, clientX: 0, clientY: 0 });
  Element.prototype.setPointerCapture = () => {};
  window.matchMedia = vi.fn(() => ({
    matches: false,
    addEventListener: () => {},
    removeEventListener: () => {},
  })) as unknown as typeof window.matchMedia;
  load();
  editor().setMode("edit");
  editor().setTool("connect");
  editor().setInteracting(false);
});

afterEach(() => {
  cleanup();
  delete (Element.prototype as Partial<Element>).setPointerCapture;
  delete (window as Partial<Window>).matchMedia;
});

const hit = (id: string) => document.querySelector(`[data-connector-hit='${id}']`)!;
const visible = (id: string) => document.querySelector(`[data-connector-id='${id}']`)!;
const nodeHit = (id: string) => document.querySelector(`[data-node-id='${id}'] polygon`)!;
const pressNode = (id: string, x: number, y: number, init: object = {}) =>
  fireEvent.pointerDown(nodeHit(id), { button: 0, pointerId: 1, clientX: x, clientY: y, ...init });
const move = (x: number, y: number) => fireEvent.pointerMove(window, { pointerId: 1, clientX: x, clientY: y });
const release = (x: number, y: number) => fireEvent.pointerUp(window, { pointerId: 1, clientX: x, clientY: y });
const press = (el: Element, x: number, y: number, init: object = {}) =>
  fireEvent.pointerDown(el, { button: 0, pointerId: 1, clientX: x, clientY: y, ...init });
const click = (el: Element, x: number, y: number, init: object = {}) => {
  press(el, x, y, init);
  release(x, y);
};

describe("connect tool", () => {
  it("press on a node, drag onto another and release adds one connector and selects it", () => {
    render(<Host />);
    pressNode("a", 0, 64);
    move(100, 100);
    expect(editor().interacting).toBe(true);
    move(256, 192);
    release(256, 192);
    expect(connectors()).toHaveLength(1);
    expect(connectors()[0]).toMatchObject({ from: { nodeId: "a" }, to: { nodeId: "b" }, waypoints: [] });
    expect(editor().selection).toEqual([connectors()[0].id]);
    expect(editor().history.past).toHaveLength(1);
    expect(editor().interacting).toBe(false);
    expect(document.querySelectorAll("[data-connector-id]")).toHaveLength(1);
    act(() => editor().undo());
    expect(connectors()).toHaveLength(0);
  });

  it("shows a dashed preview that follows the pointer, and snaps to the route over another node", () => {
    render(<Host />);
    pressNode("a", 0, 64);
    move(60, 180);
    const preview = screen.getByTestId("connect-preview");
    expect(preview.getAttribute("data-target")).toBe("");
    expect(preview.querySelector("path")!.getAttribute("d")).toBe("M 0 64 L 60 180");
    move(256, 192);
    expect(screen.getByTestId("connect-preview").getAttribute("data-target")).toBe("b");
    // The route a -> b: (2,1) -> (4,1) in tiles.
    expect(screen.getByTestId("connect-preview").querySelector("path")!.getAttribute("d")).toBe("M 64 96 L 192 160");
    release(256, 192);
    expect(screen.queryByTestId("connect-preview")).toBeNull();
  });

  it("adds nothing when released on empty canvas, on the source, or after Escape", () => {
    render(<Host />);
    pressNode("a", 0, 64);
    move(600, 600);
    release(600, 600);
    expect(connectors()).toHaveLength(0);

    pressNode("a", 0, 64);
    move(40, 90);
    release(0, 64);
    expect(connectors()).toHaveLength(0);

    pressNode("a", 0, 64);
    move(256, 192);
    fireEvent.keyDown(window, { key: "Escape" });
    expect(screen.queryByTestId("connect-preview")).toBeNull();
    expect(editor().interacting).toBe(false);
    release(256, 192);
    expect(connectors()).toHaveLength(0);
    expect(editor().history.past).toHaveLength(0);
  });

  it("a press and release without a drag does nothing", () => {
    render(<Host />);
    click(nodeHit("a"), 0, 64);
    expect(connectors()).toHaveLength(0);
    expect(editor().selection).toEqual([]);
  });

  it("works in edit mode with the connect tool only", () => {
    render(<Host />);
    act(() => editor().setMode("view"));
    pressNode("a", 0, 64);
    move(256, 192);
    release(256, 192);
    act(() => editor().setMode("edit"));
    act(() => editor().setTool("select"));
    pressNode("a", 0, 64);
    move(256, 192);
    release(256, 192);
    expect(connectors()).toHaveLength(0);
  });
});

describe("ConnectorLayer", () => {
  it("draws each connector below the nodes with the route between footprint side midpoints", () => {
    load([{}]);
    render(<Host />);
    expect(visible("k0").getAttribute("d")).toBe("M 64 96 L 192 160");
    const layer = document.querySelector(".connector-layer")!;
    const nodeLayer = document.querySelector(".node-layer")!;
    expect(layer.compareDocumentPosition(nodeLayer) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it("puts the arrowhead at the target, or at the source when the flow is backward", () => {
    load([{}, { flow: "backward" }, { flow: "forward" }]);
    render(<Host />);
    expect(visible("k0").getAttribute("marker-end")).toBe("url(#connector-arrow)");
    expect(visible("k0").hasAttribute("marker-start")).toBe(false);
    expect(visible("k1").getAttribute("marker-start")).toBe("url(#connector-arrow)");
    expect(visible("k1").hasAttribute("marker-end")).toBe(false);
    expect(visible("k2").getAttribute("marker-end")).toBe("url(#connector-arrow)");
  });

  it("marks the dashed style", () => {
    load([{ style: "dashed" }, {}]);
    render(<Host />);
    expect(visible("k0").getAttribute("data-style")).toBe("dashed");
    expect(visible("k1").getAttribute("data-style")).toBe("solid");
  });

  it("applies the flow classes only in view mode", () => {
    load([{ flow: "forward" }, { flow: "backward" }, { flow: "none" }]);
    render(<Host />);
    expect(visible("k0").classList.contains("flow-forward")).toBe(false);
    act(() => editor().setMode("view"));
    expect(visible("k0").classList.contains("flow-forward")).toBe(true);
    expect(visible("k1").classList.contains("flow-backward")).toBe(true);
    expect(visible("k2").getAttribute("class")).not.toMatch(/flow-/);
    expect(document.querySelectorAll("[data-connector-hit]")).toHaveLength(0);
  });

  it("renders a label at the midpoint of the route", () => {
    load([{ label: "HTTPS" }, {}]);
    render(<Host />);
    const labels = document.querySelectorAll(".connector__label");
    expect(labels).toHaveLength(1);
    expect(labels[0].textContent).toBe("HTTPS");
    expect((labels[0] as HTMLElement).style.left).toBe("128px");
    expect((labels[0] as HTMLElement).style.top).toBe("128px");
  });

  it("skips a connector whose node is missing", () => {
    load([{ to: { nodeId: "gone" } }]);
    render(<Host />);
    expect(document.querySelectorAll("[data-connector-id]")).toHaveLength(0);
  });

  it("goes through the waypoints", () => {
    load([{ waypoints: [{ x: 2, y: 3 }] }]);
    render(<Host />);
    expect(visible("k0").getAttribute("d")).toContain("Q");
  });
});

describe("selecting connectors", () => {
  beforeEach(() => {
    act(() => editor().setTool("select"));
    load([{}]);
  });

  it("a click on the hit path selects the connector and shows the halo", () => {
    render(<Host />);
    expect(screen.queryByTestId("connector-selection")).toBeNull();
    click(hit("k0"), MID.x, MID.y);
    expect(editor().selection).toEqual(["k0"]);
    expect(screen.getAllByTestId("connector-selection")).toHaveLength(1);
  });

  it("shift-click adds and toggles; a click on empty canvas clears", () => {
    render(<Host />);
    click(nodeHit("a"), 0, 64);
    click(hit("k0"), MID.x, MID.y, { shiftKey: true });
    expect(editor().selection).toEqual(["a", "k0"]);
    click(hit("k0"), MID.x, MID.y, { shiftKey: true });
    expect(editor().selection).toEqual(["a"]);
    click(hit("k0"), MID.x, MID.y);
    click(screen.getByTestId("canvas"), 600, 600);
    expect(editor().selection).toEqual([]);
  });

  it("dragging from a connector moves nothing and a marquee does not take it", () => {
    render(<Host />);
    press(hit("k0"), MID.x, MID.y);
    move(300, 300);
    release(300, 300);
    expect(editor().history.past).toHaveLength(0);
    fireEvent.pointerDown(screen.getByTestId("canvas"), { button: 0, pointerId: 1, clientX: -50, clientY: 0 });
    move(400, 250);
    release(400, 250);
    expect(editor().selection).toEqual(["a", "b"]);
  });

  it("deleting a node removes its connector from the selection", () => {
    render(<Host />);
    click(hit("k0"), MID.x, MID.y);
    act(() => editor().select(["k0", "a"]));
    fireEvent.keyDown(document.body, { key: "Delete" });
    expect(connectors()).toHaveLength(0);
    expect(editor().selection).toEqual([]);
  });

  it("a double-click adds one waypoint at the tile under the pointer, in one undo step", () => {
    render(<Host />);
    click(hit("k0"), MID.x, MID.y);
    const before = editor().history.past.length;
    click(hit("k0"), MID.x, MID.y);
    // Screen (128, 112) is world (3, 1): tile (3, 1).
    expect(connectors()[0].waypoints).toEqual([{ x: 3, y: 1 }]);
    expect(editor().history.past.length).toBe(before + 1);
    expect(visible("k0").getAttribute("d")).toContain("Q");
    act(() => editor().undo());
    expect(connectors()[0].waypoints).toEqual([]);
  });

  it("two clicks far apart are not a double-click", () => {
    render(<Host />);
    click(hit("k0"), MID.x, MID.y);
    click(hit("k0"), MID.x + 40, MID.y + 20);
    expect(connectors()[0].waypoints).toEqual([]);
  });

  it("a press somewhere else between two clicks on the connector breaks the double-click", () => {
    render(<Host />);
    click(hit("k0"), MID.x, MID.y);
    click(screen.getByTestId("canvas"), 600, 600);
    click(hit("k0"), MID.x, MID.y);
    expect(connectors()[0].waypoints).toEqual([]);
    expect(editor().selection).toEqual(["k0"]);
  });

  it("does not add a waypoint with the connect tool", () => {
    render(<Host />);
    act(() => editor().setTool("connect"));
    click(hit("k0"), MID.x, MID.y);
    click(hit("k0"), MID.x, MID.y);
    expect(connectors()[0].waypoints).toEqual([]);
  });
});

describe("waypoint handles", () => {
  const wps = [
    { x: 2, y: 3 },
    { x: 6, y: 3 },
  ];
  beforeEach(() => {
    act(() => editor().setTool("select"));
    load([{ waypoints: wps }]);
  });

  it("show only while the connector is selected, as focusable buttons labelled Waypoint N", () => {
    render(<Host />);
    expect(screen.queryAllByRole("button", { name: /Waypoint/ })).toHaveLength(0);
    act(() => editor().select(["k0"]));
    const handles = screen.getAllByRole("button", { name: /Waypoint/ });
    expect(handles.map((h) => h.getAttribute("aria-label"))).toEqual(["Waypoint 1", "Waypoint 2"]);
    expect(handles[0].getAttribute("tabindex")).toBe("0");
    act(() => editor().clearSelection());
    expect(screen.queryAllByRole("button", { name: /Waypoint/ })).toHaveLength(0);
  });

  it("keep a 12 px hit target at any zoom", () => {
    render(<Host />);
    act(() => editor().select(["k0"]));
    act(() => editor().setView({ panX: 0, panY: 0, zoom: 2 }));
    const h = screen.getByRole("button", { name: "Waypoint 1" });
    expect(h.style.transform).toContain("scale(0.5)");
    expect(h.className).toContain("waypoint-handle");
  });

  it("drag to another tile; the route follows live and one undo step commits on release", () => {
    render(<Host />);
    act(() => editor().select(["k0"]));
    const h = screen.getByRole("button", { name: "Waypoint 1" });
    // Waypoint tile (2,3): centre (2.5,3.5) is screen (-64, 192). Drag to tile (4,5): centre screen (-64, 288).
    const before = editor().history.past.length;
    fireEvent.pointerDown(h, { button: 0, pointerId: 1, clientX: -64, clientY: 192 });
    move(-64, 240);
    move(-64, 290);
    expect(editor().interacting).toBe(true);
    expect(useConnectorGesture.getState().waypoint).toMatchObject({ connectorId: "k0", index: 0, tile: { x: 4, y: 5 } });
    expect(connectors()[0].waypoints[0]).toEqual({ x: 2, y: 3 });
    release(-64, 290);
    expect(connectors()[0].waypoints[0]).toEqual({ x: 4, y: 5 });
    expect(editor().history.past.length).toBe(before + 1);
    expect(editor().interacting).toBe(false);
    expect(editor().selection).toEqual(["k0"]);
    act(() => editor().undo());
    expect(connectors()[0].waypoints[0]).toEqual({ x: 2, y: 3 });
  });

  it("Escape cancels a waypoint drag", () => {
    render(<Host />);
    act(() => editor().select(["k0"]));
    const h = screen.getByRole("button", { name: "Waypoint 1" });
    fireEvent.pointerDown(h, { button: 0, pointerId: 1, clientX: -64, clientY: 192 });
    move(-64, 290);
    fireEvent.keyDown(window, { key: "Escape" });
    expect(useConnectorGesture.getState().waypoint).toBeNull();
    release(-64, 290);
    expect(connectors()[0].waypoints[0]).toEqual({ x: 2, y: 3 });
    expect(editor().history.past).toHaveLength(0);
  });

  it("pressing a handle does not clear the selection or start a marquee", () => {
    render(<Host />);
    act(() => editor().select(["k0"]));
    const h = screen.getByRole("button", { name: "Waypoint 2" });
    fireEvent.pointerDown(h, { button: 0, pointerId: 1, clientX: 0, clientY: 0 });
    release(0, 0);
    expect(editor().selection).toEqual(["k0"]);
  });

  it("Delete or Backspace on a focused handle removes that waypoint, not the connector", () => {
    render(<Host />);
    act(() => editor().select(["k0"]));
    const h = screen.getByRole("button", { name: "Waypoint 1" });
    h.focus();
    fireEvent.keyDown(h, { key: "Delete" });
    expect(connectors()).toHaveLength(1);
    expect(connectors()[0].waypoints).toEqual([wps[1]]);
    const next = screen.getByRole("button", { name: "Waypoint 1" });
    fireEvent.keyDown(next, { key: "Backspace" });
    expect(connectors()[0].waypoints).toEqual([]);
    expect(connectors()).toHaveLength(1);
    expect(editor().history.past).toHaveLength(2);
  });

  it("arrow keys on a focused handle move it one tile", () => {
    render(<Host />);
    act(() => editor().select(["k0"]));
    const h = screen.getByRole("button", { name: "Waypoint 1" });
    fireEvent.keyDown(h, { key: "ArrowRight" });
    expect(connectors()[0].waypoints[0]).toEqual({ x: 3, y: 3 });
    fireEvent.keyDown(screen.getByRole("button", { name: "Waypoint 1" }), { key: "ArrowUp" });
    expect(connectors()[0].waypoints[0]).toEqual({ x: 3, y: 2 });
  });

  it("deleting a waypoint moves focus to the neighbouring handle, and to the connector focus target when none remain", () => {
    render(<Host />);
    act(() => editor().select(["k0"]));

    // Delete the last waypoint (Waypoint 2): focus moves to Waypoint 1 (previous index).
    const second = screen.getByRole("button", { name: "Waypoint 2" });
    second.focus();
    fireEvent.keyDown(second, { key: "Delete" });
    const remaining = screen.getByRole("button", { name: "Waypoint 1" });
    expect(document.activeElement).toBe(remaining);

    // Pressing Delete again on document.activeElement removes the remaining waypoint, not the connector.
    fireEvent.keyDown(document.activeElement!, { key: "Delete" });
    expect(connectors()).toHaveLength(1);
    expect(connectors()[0].waypoints).toEqual([]);
    const connectorTarget = document.querySelector<HTMLElement>("[data-connector-focus='k0']");
    expect(connectorTarget).not.toBeNull();
    expect(document.activeElement).toBe(connectorTarget);
  });

  it("cancels an in-flight waypoint drag on View mode switch, diagram switch, or unmount", () => {
    const startDrag = () => {
      act(() => editor().setMode("edit"));
      load([{ waypoints: wps }]);
      const view = render(<Host />);
      act(() => editor().select(["k0"]));
      const h = screen.getByRole("button", { name: "Waypoint 1" });
      fireEvent.pointerDown(h, { button: 0, pointerId: 1, clientX: -64, clientY: 192 });
      move(-64, 290);
      expect(useConnectorGesture.getState().waypoint).not.toBeNull();
      expect(editor().interacting).toBe(true);
      return view;
    };

    // 1. Switching to View mode cancels drag and ignores subsequent pointerup.
    let view = startDrag();
    act(() => editor().setMode("view"));
    expect(useConnectorGesture.getState().waypoint).toBeNull();
    expect(editor().interacting).toBe(false);
    release(-64, 290);
    expect(connectors()[0].waypoints[0]).toEqual({ x: 2, y: 3 });
    view.unmount();

    // 2. Switching diagrams cancels drag and never mutates the newly loaded diagram.
    view = startDrag();
    act(() =>
      editor().loadDiagram({
        ...createDiagram("Other"),
        nodes: [node("a", 0), node("b", 4)],
        connectors: [
          {
            id: "k0",
            from: { nodeId: "a" },
            to: { nodeId: "b" },
            waypoints: [{ x: 9, y: 9 }],
            style: "solid",
            flow: "none",
          },
        ],
      }),
    );
    expect(useConnectorGesture.getState().waypoint).toBeNull();
    expect(editor().interacting).toBe(false);
    release(-64, 290);
    expect(connectors()[0].waypoints[0]).toEqual({ x: 9, y: 9 });
    view.unmount();

    // 3. Unmounting mid-drag cancels drag and cleans up window listeners.
    view = startDrag();
    view.unmount();
    expect(useConnectorGesture.getState().waypoint).toBeNull();
    expect(editor().interacting).toBe(false);
    release(-64, 290);
    expect(connectors()[0].waypoints[0]).toEqual({ x: 2, y: 3 });
  });
});

describe("keyboard connector selection", () => {
  beforeEach(() => {
    act(() => editor().setTool("select"));
    load([{ label: "HTTPS" }]);
  });

  it("exposes a keyboard-reachable focus target in edit mode that selects on Enter/Space and toggles on Shift", () => {
    render(<Host />);
    const target = screen.getByRole("button", { name: /Connector.*HTTPS/i });
    expect(target.getAttribute("data-connector-focus")).toBe("k0");

    target.focus();
    fireEvent.keyDown(target, { key: "Enter" });
    expect(editor().selection).toEqual(["k0"]);

    // Shift+Space toggles it off from selection.
    fireEvent.keyDown(target, { key: " ", shiftKey: true });
    expect(editor().selection).toEqual([]);

    // Shift+Enter adds it to an existing node selection.
    act(() => editor().select(["a"]));
    fireEvent.keyDown(target, { key: "Enter", shiftKey: true });
    expect(editor().selection).toEqual(["a", "k0"]);

    // Space selects only the connector.
    fireEvent.keyDown(target, { key: " " });
    expect(editor().selection).toEqual(["k0"]);

    // Not rendered in view mode.
    act(() => editor().setMode("view"));
    expect(screen.queryByRole("button", { name: /Connector.*HTTPS/i })).toBeNull();
  });
});
