import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createDiagram } from "../../core/model";
import { useEditor } from "../../store/editorStore";
import { NodeLayer } from "../NodeLayer";
import { useGesture } from "../useCanvasPointer";
import { Viewport } from "../Viewport";

const node = (id: string, x: number) => ({ id, iconId: "x/y", tile: { x, y: 0 }, intensity: 0.5, play: false });
// Unknown icons are 2x2; with no pan or zoom, node a's centre is at canvas (0, 64) and b's at (256, 192).
const editor = () => useEditor.getState();
const tileOf = (id: string) => editor().history.present.nodes.find((n) => n.id === id)!.tile;

beforeEach(() => {
  Element.prototype.setPointerCapture = () => {};
  window.matchMedia = vi.fn(() => ({
    matches: false,
    addEventListener: () => {},
    removeEventListener: () => {},
  })) as unknown as typeof window.matchMedia;
  editor().loadDiagram({ ...createDiagram("Test"), nodes: [node("a", 0), node("b", 4)] });
  editor().setMode("edit");
  editor().setTool("select");
  editor().setInteracting(false);
  render(
    <Viewport>
      <NodeLayer />
    </Viewport>,
  );
});

afterEach(() => {
  cleanup();
  delete (Element.prototype as Partial<Element>).setPointerCapture;
  delete (window as Partial<Window>).matchMedia;
});

const press = (id: string, x = 0, y = 64, init: object = {}) =>
  fireEvent.pointerDown(document.querySelector(`[data-node-id='${id}'] polygon`)!, {
    button: 0,
    pointerId: 1,
    clientX: x,
    clientY: y,
    ...init,
  });
const move = (x: number, y: number) => fireEvent.pointerMove(window, { pointerId: 1, clientX: x, clientY: y });
const release = (x: number, y: number) => fireEvent.pointerUp(window, { pointerId: 1, clientX: x, clientY: y });

describe("select tool pointer handling", () => {
  it("selects on press, and a click on one of a group narrows to it", () => {
    editor().select(["a", "b"]);
    press("a");
    expect(editor().selection).toEqual(["a", "b"]);
    release(0, 64);
    expect(editor().selection).toEqual(["a"]);
  });

  it("holds a drag below 3 px as a click", () => {
    press("a");
    move(2, 65);
    expect(useGesture.getState().gesture).toBeNull();
    expect(editor().interacting).toBe(false);
    release(2, 65);
    expect(tileOf("a")).toEqual({ x: 0, y: 0 });
  });

  it("sets interacting while moving, shows a ghost, and commits one undoable move on release", () => {
    press("a");
    move(192, 160); // +3 tiles in x
    expect(editor().interacting).toBe(true);
    expect(useGesture.getState().gesture).toMatchObject({ kind: "move", delta: { x: 3, y: 0 }, ok: false });
    // a at 3..5 would overlap b at 4..6; one tile less is fine.
    move(128, 128);
    expect(useGesture.getState().gesture).toMatchObject({ delta: { x: 2, y: 0 }, ok: true });
    expect(tileOf("a")).toEqual({ x: 0, y: 0 });
    release(128, 128);
    expect(tileOf("a")).toEqual({ x: 2, y: 0 });
    expect(editor().interacting).toBe(false);
    expect(useGesture.getState().gesture).toBeNull();
    editor().undo();
    expect(tileOf("a")).toEqual({ x: 0, y: 0 });
  });

  it("changes nothing when the move is refused, and on Escape", () => {
    press("a");
    move(192, 160);
    release(192, 160);
    expect(tileOf("a")).toEqual({ x: 0, y: 0 });
    expect(editor().history.past).toHaveLength(0);

    press("a");
    move(128, 128);
    fireEvent.keyDown(window, { key: "Escape" });
    expect(useGesture.getState().gesture).toBeNull();
    expect(editor().interacting).toBe(false);
    release(128, 128);
    expect(tileOf("a")).toEqual({ x: 0, y: 0 });
  });

  it("does nothing in view mode, with another tool, with Space held, or with another button", () => {
    editor().setMode("view");
    press("a");
    expect(editor().selection).toEqual([]);
    editor().setMode("edit");
    editor().setTool("zone");
    press("a");
    expect(editor().selection).toEqual([]);
    editor().setTool("select");
    press("a", 0, 64, { button: 2 });
    expect(editor().selection).toEqual([]);
    fireEvent.keyDown(window, { code: "Space" });
    press("a");
    expect(editor().selection).toEqual([]);
    fireEvent.keyUp(window, { code: "Space" });
  });

  it("marquee selects by footprint centre and clears on an empty click", () => {
    const canvas = screen.getByTestId("canvas");
    fireEvent.pointerDown(canvas, { button: 0, pointerId: 1, clientX: -50, clientY: 0 });
    move(50, 100);
    expect(useGesture.getState().gesture?.kind).toBe("marquee");
    release(50, 100);
    expect(editor().selection).toEqual(["a"]);

    fireEvent.pointerDown(canvas, { button: 0, pointerId: 1, clientX: 200, clientY: 150, shiftKey: true });
    move(300, 250);
    release(300, 250);
    expect(editor().selection).toEqual(["a", "b"]);

    fireEvent.pointerDown(canvas, { button: 0, pointerId: 1, clientX: 600, clientY: 600 });
    release(600, 600);
    expect(editor().selection).toEqual([]);
  });
});
