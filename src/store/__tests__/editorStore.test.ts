import { beforeEach, describe, expect, it } from "vitest";
import { addConnector, addNode, deleteItems, setTitle } from "../../core/commands";
import { createDiagram } from "../../core/model";
import { useEditor } from "../editorStore";

const initial = () => useEditor.getState();

beforeEach(() => {
  initial().loadDiagram(createDiagram("Test"));
  initial().setMode("edit");
  initial().setTool("select");
  initial().setInteracting(false);
});

describe("dispatch", () => {
  it("commits a changed diagram and returns true", () => {
    const ok = initial().dispatch((d) => setTitle(d, "Renamed"));
    expect(ok).toBe(true);
    expect(initial().history.present.title).toBe("Renamed");
    expect(initial().history.past).toHaveLength(1);
  });

  it("leaves history untouched and returns false when the command is refused", () => {
    const before = initial().history;
    expect(initial().dispatch(() => null)).toBe(false);
    expect(initial().history).toBe(before);
  });

  it("treats a returned same reference as no change: true, no history entry", () => {
    const before = initial().history;
    expect(initial().dispatch((d) => d)).toBe(true);
    expect(initial().history).toBe(before);
  });

  it("passes a ctx that knows icon footprints, so overlapping nodes are refused", () => {
    const add = (x: number) =>
      initial().dispatch(
        (d, ctx) => addNode(d, ctx, { iconId: "missing-icon", tile: { x, y: 0 } })?.diagram ?? null,
      );
    expect(add(0)).toBe(true);
    expect(add(1)).toBe(false);
    expect(initial().history.present.nodes).toHaveLength(1);
  });
});

describe("undo and redo", () => {
  it("walk the history", () => {
    initial().dispatch((d) => setTitle(d, "One"));
    initial().undo();
    expect(initial().history.present.title).toBe("Test");
    initial().redo();
    expect(initial().history.present.title).toBe("One");
  });

  it("do not touch the view", () => {
    initial().dispatch((d) => setTitle(d, "One"));
    initial().setView({ panX: 10, panY: 20, zoom: 2 });
    initial().undo();
    expect(initial().view).toEqual({ panX: 10, panY: 20, zoom: 2 });
  });
});

describe("loadDiagram", () => {
  it("empties past and future and clears the selection", () => {
    initial().dispatch((d) => setTitle(d, "One"));
    initial().undo();
    initial().select(["a"]);
    const fresh = createDiagram("Fresh");
    initial().loadDiagram(fresh);
    expect(initial().history.past).toEqual([]);
    expect(initial().history.future).toEqual([]);
    expect(initial().history.present).toBe(fresh);
    expect(initial().selection).toEqual([]);
  });

  it("restores the view saved in the diagram", () => {
    const d = { ...createDiagram("Saved"), view: { panX: 7, panY: 8, zoom: 1.5 } };
    initial().loadDiagram(d);
    expect(initial().view).toEqual({ panX: 7, panY: 8, zoom: 1.5 });
  });
});

describe("selection", () => {
  it("replaces by default and adds when additive, without duplicates", () => {
    initial().select(["a", "b"]);
    expect(initial().selection).toEqual(["a", "b"]);
    initial().select(["b", "c"], true);
    expect(initial().selection).toEqual(["a", "b", "c"]);
    initial().select(["z"]);
    expect(initial().selection).toEqual(["z"]);
    initial().clearSelection();
    expect(initial().selection).toEqual([]);
  });
});

describe("simple setters", () => {
  it("set mode, tool, view and interacting", () => {
    initial().setMode("view");
    initial().setTool("zone");
    initial().setView({ panX: 1, panY: 2, zoom: 0.5 });
    initial().setInteracting(true);
    expect(initial()).toMatchObject({
      mode: "view",
      tool: "zone",
      view: { panX: 1, panY: 2, zoom: 0.5 },
      interacting: true,
    });
  });
});

describe("selection pruning", () => {
  /** Two nodes and a connector between them, selected. */
  const setup = () => {
    let a = "";
    let b = "";
    let c = "";
    initial().dispatch((d, ctx) => {
      const r = addNode(d, ctx, { iconId: "missing-icon", tile: { x: 0, y: 0 } })!;
      a = r.id;
      return r.diagram;
    });
    initial().dispatch((d, ctx) => {
      const r = addNode(d, ctx, { iconId: "missing-icon", tile: { x: 6, y: 0 } })!;
      b = r.id;
      return r.diagram;
    });
    initial().dispatch((d) => {
      const r = addConnector(d, a, b)!;
      c = r.id;
      return r.diagram;
    });
    initial().select([a, b, c]);
    return { a, b, c };
  };

  it("drops ids that a command removed, including connectors that went with a node", () => {
    const { a, b, c } = setup();
    initial().dispatch((d) => deleteItems(d, [a]));
    expect(initial().selection).toEqual([b]);
    expect(initial().selection).not.toContain(c);
  });

  it("drops ids that an undo removed, and keeps those that exist", () => {
    const { a, b } = setup();
    initial().undo(); // the connector is gone
    expect(initial().selection).toEqual([a, b]);
    initial().undo(); // node b is gone
    expect(initial().selection).toEqual([a]);
  });

  it("drops ids a redo removed", () => {
    const { a, b, c } = setup();
    initial().dispatch((d) => deleteItems(d, [a]));
    initial().undo();
    initial().select([a, b, c]);
    initial().redo();
    expect(initial().selection).toEqual([b]);
  });

  it("keeps the same selection array when nothing was pruned", () => {
    const { a } = setup();
    initial().select([a]);
    const before = initial().selection;
    initial().dispatch((d) => setTitle(d, "Renamed"));
    expect(initial().selection).toBe(before);
  });
});
