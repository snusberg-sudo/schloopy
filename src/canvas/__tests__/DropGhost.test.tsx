import { cleanup, createEvent, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { addNode } from "../../core/commands";
import { createDiagram } from "../../core/model";
import { allIcons, registerIcons, unregisterIcon } from "../../icons/registry";
import type { IconDefinition } from "../../icons/types";
import { useEditor } from "../../store/editorStore";
import { ICON_DRAG_TYPE, useIconDrag } from "../iconDrag";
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
  unregisterIcon("t/box");
  registerIcons(saved);
});

const canvas = () => screen.getByTestId("canvas");
const dataTransfer = (types: string[] = [ICON_DRAG_TYPE]) => ({
  types,
  dropEffect: "none",
  getData: (t: string) => (t === ICON_DRAG_TYPE ? "t/box" : ""),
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
});
