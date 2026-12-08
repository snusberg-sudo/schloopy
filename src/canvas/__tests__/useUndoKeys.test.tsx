import { cleanup, fireEvent, render } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { addZone } from "../../core/commands";
import { createDiagram } from "../../core/model";
import { useEditor } from "../../store/editorStore";
import { useUndoKeys } from "../useUndoKeys";

function Host() {
  useUndoKeys();
  return <input data-testid="field" />;
}

const zones = () => useEditor.getState().history.present.zones.length;

beforeEach(() => {
  useEditor.getState().loadDiagram(createDiagram("Test"));
  useEditor.getState().setMode("edit");
  useEditor.getState().dispatch((d) => addZone(d, { x: 0, y: 0 }, { x: 2, y: 2 }).diagram);
  render(<Host />);
});
afterEach(cleanup);

describe("useUndoKeys", () => {
  it("undoes on Ctrl+Z or Cmd+Z and redoes with Shift", () => {
    fireEvent.keyDown(document.body, { key: "z", ctrlKey: true });
    expect(zones()).toBe(0);
    fireEvent.keyDown(document.body, { key: "Z", metaKey: true, shiftKey: true });
    expect(zones()).toBe(1);
    fireEvent.keyDown(document.body, { key: "z", metaKey: true });
    expect(zones()).toBe(0);
  });

  it("does nothing in text entry, in view mode, or without a modifier", () => {
    fireEvent.keyDown(document.querySelector("input")!, { key: "z", ctrlKey: true });
    expect(zones()).toBe(1);
    fireEvent.keyDown(document.body, { key: "z" });
    expect(zones()).toBe(1);
    useEditor.getState().setMode("view");
    fireEvent.keyDown(document.body, { key: "z", ctrlKey: true });
    expect(zones()).toBe(1);
  });
});
