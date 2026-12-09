import { cleanup, createEvent, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { addNode } from "../../core/commands";
import { createDiagram, type UserIcon } from "../../core/model";
import { resolveDiagramIcon, syncMyIconsToRegistry } from "../../icons/myIcons";
import { allIcons, registerIcons, unregisterIcon } from "../../icons/registry";
import type { IconDefinition } from "../../icons/types";
import { resetPersistenceForTests, usePersistence } from "../../persistence/persistenceStore";
import { useEditor } from "../../store/editorStore";
import { ICON_DRAG_TYPE, useIconDrag } from "../iconDrag";
import { placeIconNearCentre } from "../placeIcon";
import { Viewport } from "../Viewport";

const FAKE: IconDefinition = {
  id: "t/box",
  name: "Box",
  pack: "schloopy",
  tags: [],
  kind: "static",
  footprint: { w: 2, h: 2 },
  calibration: { scale: 0.75, dx: 0, dy: 0 },
  mount: () => ({ update() {}, destroy() {} }),
};

let saved: IconDefinition[];

beforeEach(() => {
  saved = allIcons();
  registerIcons([FAKE]);
  useEditor.getState().loadDiagram(createDiagram("Test"));
  useEditor.getState().setMode("edit");
  useIconDrag.getState().start("t/box");
  render(<Viewport />);
});

afterEach(() => {
  cleanup();
  useIconDrag.getState().end();
  resetPersistenceForTests();
  unregisterIcon("t/box");
  registerIcons(saved);
});

const canvas = () => screen.getByTestId("canvas");
const dataTransfer = (types: string[] = [ICON_DRAG_TYPE], id = "t/box") => ({
  types,
  dropEffect: "none",
  getData: (t: string) => (t === ICON_DRAG_TYPE ? id : ""),
});
/** Pointer position that centres a 2x2 footprint on tile (x, y): screen of world (x+1, y+1). */
const at = (x: number, y: number) => ({ clientX: (x - y) * 64, clientY: (x + y + 2) * 32 });
type DragInit = { dataTransfer?: ReturnType<typeof dataTransfer>; clientX?: number; clientY?: number; relatedTarget?: EventTarget };

/** jsdom has no DragEvent, so the pointer position is set on the event by hand. Returns false if default was prevented. */
function drag(type: "dragOver" | "drop" | "dragLeave", init: DragInit): boolean {
  const event = createEvent[type](canvas(), init);
  for (const key of ["clientX", "clientY"] as const) {
    if (init[key] !== undefined) Object.defineProperty(event, key, { value: init[key] });
  }
  return fireEvent(canvas(), event);
}
const nodes = () => useEditor.getState().history.present.nodes;

describe("DropGhost", () => {
  it("shows an ok diamond on the tile under the footprint's centre", () => {
    drag("dragOver", { dataTransfer: dataTransfer(), ...at(3, 2) });
    const ghost = screen.getByTestId("drop-ghost");
    expect(ghost.dataset.tile).toBe("3,2");
    expect(ghost.dataset.ok).toBe("true");
  });

  it("is danger-tinted where the drop would overlap a node", () => {
    useEditor.getState().dispatch((d, ctx) => addNode(d, ctx, { iconId: "t/box", tile: { x: 3, y: 2 } })?.diagram ?? null);
    drag("dragOver", { dataTransfer: dataTransfer(), ...at(4, 3) });
    expect(screen.getByTestId("drop-ghost").dataset.ok).toBe("false");
  });

  it("goes away when the pointer leaves the canvas", () => {
    drag("dragOver", { dataTransfer: dataTransfer(), ...at(3, 2) });
    drag("dragLeave", { relatedTarget: document.body });
    expect(screen.queryByTestId("drop-ghost")).toBeNull();
  });

  it("ignores drags that are not library icons", () => {
    const prevented = !drag("dragOver", { dataTransfer: dataTransfer(["Files"]), ...at(3, 2) });
    expect(prevented).toBe(false);
    expect(screen.queryByTestId("drop-ghost")).toBeNull();
  });

  it("shows nothing in view mode", () => {
    useEditor.getState().setMode("view");
    drag("dragOver", { dataTransfer: dataTransfer(), ...at(3, 2) });
    expect(screen.queryByTestId("drop-ghost")).toBeNull();
  });
});

describe("drop", () => {
  it("adds the node on the tile under the footprint's centre and selects it", () => {
    drag("drop", { dataTransfer: dataTransfer(), ...at(3, 2) });
    expect(nodes()).toHaveLength(1);
    expect(nodes()[0]).toMatchObject({ iconId: "t/box", tile: { x: 3, y: 2 } });
    expect(useEditor.getState().selection).toEqual([nodes()[0]!.id]);
    expect(useIconDrag.getState().iconId).toBeNull();
  });

  it("does nothing when the footprint would overlap", () => {
    drag("drop", { dataTransfer: dataTransfer(), ...at(3, 2) });
    drag("drop", { dataTransfer: dataTransfer(), ...at(4, 3) });
    expect(nodes()).toHaveLength(1);
  });

  it("does nothing in view mode", () => {
    useEditor.getState().setMode("view");
    drag("drop", { dataTransfer: dataTransfer(), ...at(3, 2) });
    expect(nodes()).toHaveLength(0);
  });

  it("isolates a colliding My icon from a different embedded diagram icon during ghost preview, drop, and centre placement", () => {
    const SVG_A = "data:image/svg+xml;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciPjxyZWN0Lz48L3N2Zz4=";
    const SVG_B = "data:image/svg+xml;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciPjxjaXJjbGUvPjwvc3ZnPg==";

    const myIconA: UserIcon = {
      id: "x",
      name: "My Icon A",
      svgDataUrl: SVG_A,
      footprint: { w: 1, h: 1 },
      calibration: { scale: 1, dx: 0, dy: 0 },
    };
    const embeddedIconB: UserIcon = {
      id: "x",
      name: "Embedded Icon B",
      svgDataUrl: SVG_B,
      footprint: { w: 3, h: 3 },
      calibration: { scale: 1, dx: 0, dy: 0 },
    };

    // Register My icon A in persistence + registry.
    usePersistence.setState({ myIcons: [myIconA] });
    syncMyIconsToRegistry([myIconA]);

    // Active diagram already embeds id "x" with different SVG_B (3x3) and has a node at (0,0) covering 0..2, 0..2.
    useEditor.getState().loadDiagram({
      ...createDiagram("Imported"),
      userIcons: [embeddedIconB],
      nodes: [
        {
          id: "existing",
          iconId: "user/x",
          tile: { x: 0, y: 0 },
          intensity: 0.5,
          play: false,
        },
      ],
    });

    // Drag My icon A ("user/x", 1x1) over tile (3, 0): centre of 1x1 at (3,0) is world (3.5, 0.5) -> screen (192, 128).
    useIconDrag.getState().start("user/x");
    drag("dragOver", { dataTransfer: dataTransfer([ICON_DRAG_TYPE], "user/x"), clientX: 192, clientY: 128 });
    const ghost = screen.getByTestId("drop-ghost");
    expect(ghost.dataset.tile).toBe("3,0");
    expect(ghost.dataset.ok).toBe("true");

    // Drop My icon A at (3, 0): must mint a fresh user icon id, embed SVG_A, and preserve SVG_B for existing node.
    drag("drop", { dataTransfer: dataTransfer([ICON_DRAG_TYPE], "user/x"), clientX: 192, clientY: 128 });
    const d1 = useEditor.getState().history.present;
    expect(d1.nodes).toHaveLength(2);
    const dropped = d1.nodes[1]!;
    expect(dropped.tile).toEqual({ x: 3, y: 0 });
    expect(dropped.iconId).not.toBe("user/x");
    expect(dropped.iconId.startsWith("user/")).toBe(true);

    // Existing embedded icon B stays intact and resolves to Embedded Icon B.
    expect(d1.userIcons).toHaveLength(2);
    expect(d1.userIcons.find((u) => u.id === "x")?.svgDataUrl).toBe(SVG_B);
    expect(resolveDiagramIcon(d1, "user/x")?.name).toBe("Embedded Icon B");

    // Newly dropped node resolves to My Icon A (SVG_A, 1x1).
    const resolvedDropped = resolveDiagramIcon(d1, dropped.iconId);
    expect(resolvedDropped?.name).toBe("My Icon A");
    expect(resolvedDropped?.footprint).toEqual({ w: 1, h: 1 });
    const freshEmbedded = d1.userIcons.find((u) => `user/${u.id}` === dropped.iconId);
    expect(freshEmbedded?.svgDataUrl).toBe(SVG_A);

    // Double-click / Enter placement (placeIconNearCentre) also uses My Icon A and mints a non-colliding id.
    expect(placeIconNearCentre("user/x")).toBe(true);
    const d2 = useEditor.getState().history.present;
    expect(d2.nodes).toHaveLength(3);
    const centred = d2.nodes[2]!;
    expect(centred.iconId).not.toBe("user/x");
    expect(resolveDiagramIcon(d2, centred.iconId)?.name).toBe("My Icon A");
  });
});
