import { cleanup, render } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { addConnector, addNode, addText, addZone } from "../../core/commands";
import { createDiagram } from "../../core/model";
import { registerIcons, unregisterIcon } from "../../icons/registry";
import type { IconDefinition } from "../../icons/types";
import { useEditor } from "../../store/editorStore";
import { useShortcuts } from "../useShortcuts";

const ICON: IconDefinition = {
  id: "t/box",
  name: "Box",
  pack: "schloopy",
  tags: [],
  kind: "static",
  footprint: { w: 2, h: 2 },
  calibration: { scale: 0.75, dx: 0, dy: 0 },
  mount: () => ({ update() {}, destroy() {} }),
};

function Host() {
  useShortcuts();
  return (
    <div>
      <input data-testid="input" />
      <textarea data-testid="textarea" />
      <select data-testid="select">
        <option>a</option>
      </select>
      <div data-testid="editable" contentEditable suppressContentEditableWarning />
      <button data-testid="button">go</button>
    </div>
  );
}

const state = () => useEditor.getState();
const nodes = () => state().history.present.nodes;
const tileOf = (id: string) => nodes().find((n) => n.id === id)?.tile;
let id: string;

beforeEach(() => {
  registerIcons([ICON]);
  state().loadDiagram(createDiagram("Test"));
  state().setMode("edit");
  state().setTool("select");
  state().setInteracting(false);
  state().dispatch((d, ctx) => addNode(d, ctx, { iconId: "t/box", tile: { x: 3, y: 3 } })!.diagram);
  id = nodes()[0].id;
  state().select([id]);
  render(<Host />);
});
afterEach(() => {
  cleanup();
  unregisterIcon("t/box");
});

const press = (key: string, init: KeyboardEventInit = {}, target: Element = document.body) => {
  const ev = new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true, ...init });
  target.dispatchEvent(ev);
  return ev;
};

describe("useShortcuts", () => {
  it("Delete and Backspace remove the selection and clear it", () => {
    const ev = press("Delete");
    expect(ev.defaultPrevented).toBe(true);
    expect(nodes()).toHaveLength(0);
    expect(state().selection).toEqual([]);
    state().undo();
    state().select([id]);
    press("Backspace");
    expect(nodes()).toHaveLength(0);
  });

  it("Cmd/Ctrl+D adds one copy at +2,+2 and selects the copy", () => {
    const ev = press("d", { metaKey: true });
    expect(ev.defaultPrevented).toBe(true);
    expect(nodes()).toHaveLength(2);
    const copy = nodes()[1];
    expect(copy.tile).toEqual({ x: 5, y: 5 });
    expect(state().selection).toEqual([copy.id]);
    press("d", { ctrlKey: true });
    expect(nodes()).toHaveLength(3);
  });

  it("ArrowRight moves +1 x; the other arrows move one tile; one undo step each", () => {
    expect(press("ArrowRight").defaultPrevented).toBe(true);
    expect(tileOf(id)).toEqual({ x: 4, y: 3 });
    press("ArrowLeft");
    press("ArrowDown");
    expect(tileOf(id)).toEqual({ x: 3, y: 4 });
    press("ArrowUp");
    expect(tileOf(id)).toEqual({ x: 3, y: 3 });
    state().undo();
    expect(tileOf(id)).toEqual({ x: 3, y: 4 });
    state().undo();
    expect(tileOf(id)).toEqual({ x: 3, y: 3 });
  });

  it("a nudge refused for overlap does nothing", () => {
    state().dispatch((d, ctx) => addNode(d, ctx, { iconId: "t/box", tile: { x: 5, y: 3 } })!.diagram);
    const past = state().history.past.length;
    press("ArrowRight");
    expect(tileOf(id)).toEqual({ x: 3, y: 3 });
    expect(state().history.past).toHaveLength(past);
  });

  it("leaves arrows alone with nothing selected, and with Shift or another modifier", () => {
    expect(press("ArrowRight", { shiftKey: true }).defaultPrevented).toBe(false);
    expect(press("ArrowRight", { altKey: true }).defaultPrevented).toBe(false);
    expect(tileOf(id)).toEqual({ x: 3, y: 3 });
    state().clearSelection();
    expect(press("ArrowRight").defaultPrevented).toBe(false);
  });

  it("Cmd/Ctrl+Z undoes; Cmd/Ctrl+Shift+Z and Ctrl+Y redo", () => {
    press("ArrowRight");
    expect(press("z", { metaKey: true }).defaultPrevented).toBe(true);
    expect(tileOf(id)).toEqual({ x: 3, y: 3 });
    press("Z", { ctrlKey: true, shiftKey: true });
    expect(tileOf(id)).toEqual({ x: 4, y: 3 });
    press("z", { ctrlKey: true });
    expect(tileOf(id)).toEqual({ x: 3, y: 3 });
    press("y", { ctrlKey: true });
    expect(tileOf(id)).toEqual({ x: 4, y: 3 });
  });

  it("Cmd/Ctrl+A selects every node, connector, zone and text", () => {
    state().dispatch((d, ctx) => addNode(d, ctx, { iconId: "t/box", tile: { x: 8, y: 3 } })!.diagram);
    state().dispatch((d) => addConnector(d, nodes()[0].id, nodes()[1].id)!.diagram);
    state().dispatch((d) => addZone(d, { x: 10, y: 10 }, { x: 12, y: 12 }).diagram);
    state().dispatch((d) => addText(d, { x: 20, y: 20 }, "hi").diagram);
    state().clearSelection();
    const d = state().history.present;
    const ev = press("a", { metaKey: true });
    expect(ev.defaultPrevented).toBe(true);
    expect([...state().selection].sort()).toEqual(
      [...d.nodes, ...d.connectors, ...d.zones, ...d.texts].map((i) => i.id).sort(),
    );
    expect(d.connectors).toHaveLength(1);
    expect(state().selection).toContain(d.connectors[0].id);
  });

  it("Delete removes a selected connector and leaves its nodes", () => {
    state().dispatch((d, ctx) => addNode(d, ctx, { iconId: "t/box", tile: { x: 8, y: 3 } })!.diagram);
    state().dispatch((d) => addConnector(d, nodes()[0].id, nodes()[1].id)!.diagram);
    state().select([state().history.present.connectors[0].id]);
    press("Delete");
    expect(state().history.present.connectors).toHaveLength(0);
    expect(nodes()).toHaveLength(2);
  });

  it("Escape clears the selection and returns to the select tool", () => {
    state().setTool("zone");
    press("Escape");
    expect(state().selection).toEqual([]);
    expect(state().tool).toBe("select");
  });

  it("V, C, Z and T pick tools, in either case, without Cmd/Ctrl/Alt", () => {
    press("c");
    expect(state().tool).toBe("connect");
    press("Z", { shiftKey: true });
    expect(state().tool).toBe("zone");
    press("t");
    expect(state().tool).toBe("text");
    press("V");
    expect(state().tool).toBe("select");
    const ev = press("c", { altKey: true });
    expect(ev.defaultPrevented).toBe(false);
    expect(state().tool).toBe("select");
    press("c", { metaKey: true });
    expect(state().tool).toBe("select");
  });

  it("ignores every shortcut except Escape in view mode", () => {
    state().setMode("view");
    const past = state().history.past.length;
    for (const [key, init] of [
      ["Delete", {}],
      ["ArrowRight", {}],
      ["d", { metaKey: true }],
      ["a", { metaKey: true }],
      ["z", { metaKey: true }],
      ["c", {}],
    ] as const) {
      expect(press(key, init).defaultPrevented).toBe(false);
    }
    expect(nodes()).toHaveLength(1);
    expect(tileOf(id)).toEqual({ x: 3, y: 3 });
    expect(state().history.past).toHaveLength(past);
    expect(state().tool).toBe("select");
    press("Escape");
    expect(state().selection).toEqual([]);
  });

  it("ignores model-changing shortcuts while a drag is live", () => {
    state().setInteracting(true);
    const past = state().history.past.length;
    for (const [key, init] of [
      ["Delete", {}],
      ["ArrowRight", {}],
      ["d", { metaKey: true }],
      ["z", { metaKey: true }],
      ["y", { ctrlKey: true }],
    ] as const) {
      press(key, init);
    }
    expect(nodes()).toHaveLength(1);
    expect(tileOf(id)).toEqual({ x: 3, y: 3 });
    expect(state().history.past).toHaveLength(past);
    expect(state().selection).toEqual([id]);
  });

  it("does not double-handle Escape while a drag is live", () => {
    state().setInteracting(true);
    state().setTool("zone");
    press("Escape");
    expect(state().selection).toEqual([id]);
    expect(state().tool).toBe("zone");
  });

  describe.each([
    ["input", "input"],
    ["textarea", "textarea"],
    ["select", "select"],
    ["contenteditable", "editable"],
  ])("focus in a %s", (_name, testId) => {
    it("fires nothing and prevents nothing", () => {
      const field = document.querySelector(`[data-testid='${testId}']`)!;
      (field as HTMLElement).focus();
      const history = state().history;
      const keys: [string, KeyboardEventInit][] = [
        ["Backspace", {}],
        ["Delete", {}],
        ["a", { metaKey: true }],
        ["a", { ctrlKey: true }],
        ["ArrowRight", {}],
        ["ArrowUp", {}],
        ["z", { metaKey: true }],
        ["z", { ctrlKey: true, shiftKey: true }],
        ["y", { ctrlKey: true }],
        ["d", { metaKey: true }],
        ["d", { ctrlKey: true }],
        ["c", {}],
        ["z", {}],
        ["Escape", {}],
      ];
      for (const [key, init] of keys) expect(press(key, init, field).defaultPrevented).toBe(false);
      expect(nodes()).toHaveLength(1);
      expect(tileOf(id)).toEqual({ x: 3, y: 3 });
      expect(state().selection).toEqual([id]);
      expect(state().history).toBe(history);
      expect(state().tool).toBe("select");
    });
  });

  it("still fires from a focused button", () => {
    const button = document.querySelector("[data-testid='button']")!;
    press("Delete", {}, button);
    expect(nodes()).toHaveLength(0);
  });

  it("ignores keys that arrive mid-composition", () => {
    press("Delete", { isComposing: true });
    expect(nodes()).toHaveLength(1);
  });

  it("keeps Cmd+D from repeating while held", () => {
    press("d", { metaKey: true, repeat: true });
    expect(nodes()).toHaveLength(1);
  });

  it("lets range sliders own arrow keys while still allowing Cmd/Ctrl+Z undo", () => {
    const range = document.createElement("input");
    range.type = "range";
    document.body.append(range);
    range.focus();
    try {
      expect(press("ArrowRight", {}, range).defaultPrevented).toBe(false);
      expect(tileOf(id)).toEqual({ x: 3, y: 3 });

      // Undo works even while the range slider retains focus.
      press("ArrowRight"); // move node from body so there is a history entry
      expect(tileOf(id)).toEqual({ x: 4, y: 3 });
      range.focus();
      expect(press("z", { metaKey: true }, range).defaultPrevented).toBe(true);
      expect(tileOf(id)).toEqual({ x: 3, y: 3 });
    } finally {
      range.remove();
    }
  });

  it("ignores keydown events already handled via preventDefault()", () => {
    const button = document.querySelector("[data-testid='button']")!;
    const prevent = (ev: Event) => ev.preventDefault();
    button.addEventListener("keydown", prevent);
    try {
      press("ArrowDown", {}, button);
      expect(tileOf(id)).toEqual({ x: 3, y: 3 });
      press("Delete", {}, button);
      expect(nodes()).toHaveLength(1);
    } finally {
      button.removeEventListener("keydown", prevent);
    }
  });

  it("ignores keyboard shortcuts when focus/target is inside an open [role='menu']", () => {
    const menu = document.createElement("div");
    menu.setAttribute("role", "menu");
    const item = document.createElement("button");
    item.setAttribute("role", "menuitem");
    menu.append(item);
    document.body.append(menu);
    item.focus();
    try {
      const history = state().history;
      const keys: [string, KeyboardEventInit][] = [
        ["Delete", {}],
        ["Backspace", {}],
        ["ArrowLeft", {}],
        ["ArrowRight", {}],
        ["v", {}],
        ["c", {}],
        ["z", {}],
        ["t", {}],
        ["a", { metaKey: true }],
        ["d", { ctrlKey: true }],
        ["z", { metaKey: true }],
      ];
      for (const [key, init] of keys) {
        expect(press(key, init, item).defaultPrevented).toBe(false);
      }
      expect(nodes()).toHaveLength(1);
      expect(tileOf(id)).toEqual({ x: 3, y: 3 });
      expect(state().selection).toEqual([id]);
      expect(state().tool).toBe("select");
      expect(state().history).toBe(history);
    } finally {
      menu.remove();
    }
  });
});
