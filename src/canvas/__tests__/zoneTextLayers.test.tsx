import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createDiagram } from "../../core/model";
import { useEditor } from "../../store/editorStore";
import { TextLayer, useTextEdit } from "../TextLayer";
import { Viewport } from "../Viewport";
import { ZoneLayer } from "../ZoneLayer";
import { useZoneGesture } from "../zoneTool";

const editor = () => useEditor.getState();

/** Screen coordinates (with pan 0,0 zoom 1) for world tile point (x, y). */
const pt = (x: number, y: number) => ({ clientX: (x - y) * 64, clientY: (x + y) * 32 });

beforeEach(() => {
  Element.prototype.setPointerCapture = () => {};
  window.matchMedia = vi.fn(() => ({
    matches: false,
    addEventListener: () => {},
    removeEventListener: () => {},
  })) as unknown as typeof window.matchMedia;
  editor().loadDiagram(createDiagram("Test"));
  editor().setMode("edit");
  editor().setTool("select");
  editor().setInteracting(false);
  useTextEdit.setState({ editingId: null });
  useZoneGesture.setState({ preview: null, resize: null });
});

afterEach(() => {
  cleanup();
  delete (Element.prototype as Partial<Element>).setPointerCapture;
  delete (window as Partial<Window>).matchMedia;
});

function mount() {
  render(
    <Viewport>
      <ZoneLayer />
      <TextLayer />
    </Viewport>,
  );
}

describe("ZoneLayer and zone tool", () => {
  it("drags out a zone with tool='zone', previews live, selects it, and commits one undo step", () => {
    editor().setTool("zone");
    mount();
    const canvas = screen.getByTestId("canvas");

    fireEvent.pointerDown(canvas, { button: 0, pointerId: 1, ...pt(0, 0) });
    fireEvent.pointerMove(window, { pointerId: 1, ...pt(4, 3) });
    expect(screen.getByTestId("zone-preview")).toBeTruthy();
    expect(editor().interacting).toBe(true);

    fireEvent.pointerUp(window, { pointerId: 1, ...pt(4, 3) });
    expect(screen.queryByTestId("zone-preview")).toBeNull();
    expect(editor().interacting).toBe(false);
    expect(editor().history.present.zones).toHaveLength(1);
    const z = editor().history.present.zones[0]!;
    expect(z.from).toEqual({ x: 0, y: 0 });
    expect(z.to).toEqual({ x: 4, y: 3 });
    expect(editor().selection).toEqual([z.id]);
    expect(screen.getAllByTestId("zone-handle")).toHaveLength(4);
  });

  it("resizes a selected zone via corner handle even while zone tool is active, and skips no-op commits", () => {
    editor().loadDiagram({
      ...createDiagram("Test"),
      zones: [{ id: "z1", from: { x: 0, y: 0 }, to: { x: 4, y: 3 }, label: "DMZ", tone: "accent" }],
    });
    editor().select(["z1"]);
    editor().setTool("zone");
    mount();

    const bottom = document.querySelector("[data-testid='zone-handle'][data-corner='bottom']") as HTMLElement;
    expect(bottom).toBeTruthy();

    // Drag out and back to original corner -> no undo entry.
    fireEvent.pointerDown(bottom, { button: 0, pointerId: 2, ...pt(4, 3) });
    fireEvent.pointerMove(window, { pointerId: 2, ...pt(5, 4) });
    fireEvent.pointerMove(window, { pointerId: 2, ...pt(4, 3) });
    fireEvent.pointerUp(window, { pointerId: 2, ...pt(4, 3) });
    expect(editor().history.past).toHaveLength(0);

    // Drag to (6,5) -> commits one undo step.
    fireEvent.pointerDown(bottom, { button: 0, pointerId: 3, ...pt(4, 3) });
    fireEvent.pointerMove(window, { pointerId: 3, ...pt(6, 5) });
    fireEvent.pointerUp(window, { pointerId: 3, ...pt(6, 5) });
    expect(editor().history.present.zones[0]).toMatchObject({ from: { x: 0, y: 0 }, to: { x: 6, y: 5 } });
    expect(editor().history.past).toHaveLength(1);
  });

  it("supports arrow keys on a focused corner handle without nudging the whole zone", () => {
    editor().loadDiagram({
      ...createDiagram("Test"),
      zones: [{ id: "z1", from: { x: 0, y: 0 }, to: { x: 4, y: 3 }, tone: "neutral" }],
    });
    editor().select(["z1"]);
    mount();

    const bottom = document.querySelector("[data-testid='zone-handle'][data-corner='bottom']") as HTMLElement;
    fireEvent.keyDown(bottom, { key: "ArrowRight" });
    expect(editor().history.present.zones[0]).toMatchObject({ from: { x: 0, y: 0 }, to: { x: 5, y: 3 } });
  });
});

describe("TextLayer and text tool", () => {
  it("places a text label on click, commits trimmed text on Enter, and deletes empty on Escape/blur", () => {
    editor().setTool("text");
    mount();
    const canvas = screen.getByTestId("canvas");

    // Click at tile (2, 1) centre -> (2.5, 1.5).
    fireEvent.pointerDown(canvas, { button: 0, pointerId: 1, ...pt(2.5, 1.5) });
    fireEvent.pointerUp(window, { pointerId: 1, ...pt(2.5, 1.5) });

    const input = screen.getByTestId("text-editor") as HTMLInputElement;
    expect(document.activeElement).toBe(input);

    // Pointerdown inside the input does not steal focus or spawn another text.
    fireEvent.pointerDown(input, { button: 0, pointerId: 2 });
    expect(editor().history.present.texts).toHaveLength(1);

    fireEvent.change(input, { target: { value: "  VPC  " } });
    fireEvent.keyDown(input, { key: "Enter" });
    expect(screen.queryByTestId("text-editor")).toBeNull();
    expect(editor().history.present.texts[0]).toMatchObject({ tile: { x: 2, y: 1 }, text: "VPC" });

    // Place another and press Escape while empty -> deletes it.
    fireEvent.pointerDown(canvas, { button: 0, pointerId: 3, ...pt(4.5, 1.5) });
    fireEvent.pointerUp(window, { pointerId: 3, ...pt(4.5, 1.5) });
    const input2 = screen.getByTestId("text-editor");
    fireEvent.keyDown(input2, { key: "Escape" });
    expect(editor().history.present.texts).toHaveLength(1);

    // Place another and click canvas elsewhere while editing -> blurs & deletes empty without creating a 3rd.
    fireEvent.pointerDown(canvas, { button: 0, pointerId: 4, ...pt(4.5, 1.5) });
    fireEvent.pointerUp(window, { pointerId: 4, ...pt(4.5, 1.5) });
    expect(editor().history.present.texts).toHaveLength(2);
    fireEvent.pointerDown(canvas, { button: 0, pointerId: 5, ...pt(0.5, 3.5) });
    fireEvent.pointerUp(window, { pointerId: 5, ...pt(0.5, 3.5) });
    expect(editor().history.present.texts).toHaveLength(1);
  });

  it("double-clicking an existing text enters inline edit and Escape restores prior text", () => {
    editor().loadDiagram({
      ...createDiagram("Test"),
      texts: [{ id: "t1", tile: { x: 1, y: 1 }, text: "Ingress", size: "l" }],
    });
    mount();

    const el = document.querySelector("[data-text-id='t1']") as HTMLElement;
    fireEvent.doubleClick(el);
    const input = screen.getByTestId("text-editor") as HTMLInputElement;
    expect(input.value).toBe("Ingress");

    fireEvent.change(input, { target: { value: "Changed" } });
    fireEvent.keyDown(input, { key: "Escape" });
    expect(screen.queryByTestId("text-editor")).toBeNull();
    expect(editor().history.present.texts[0]?.text).toBe("Ingress");
  });
});
