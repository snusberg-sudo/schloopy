import { act, cleanup, render } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi, type Mock } from "vitest";
import { createDiagram, type Diagram, type DiagramNode } from "../../core/model";
import { registerIcons, unregisterIcon } from "../../icons/registry";
import type { IconDefinition, IconOptions } from "../../icons/types";
import { useEditor } from "../../store/editorStore";

const clock = vi.hoisted(() => {
  const frames = new Map<number, FrameRequestCallback>();
  let next = 1;
  return {
    frames,
    nativeRaf: (cb: FrameRequestCallback) => {
      frames.set(next, cb);
      return next++;
    },
    nativeCancelRaf: (id: number) => {
      frames.delete(id);
    },
    setFiguresHeld: vi.fn(),
    flushFrame() {
      const due = [...frames.values()];
      frames.clear();
      for (const cb of due) cb(0);
    },
  };
});

vi.mock("../figureClock", () => ({
  nativeRaf: clock.nativeRaf,
  nativeCancelRaf: clock.nativeCancelRaf,
  setFiguresHeld: clock.setFiguresHeld,
}));

import { NodeLayer } from "../NodeLayer";

type Mounted = {
  host: HTMLElement;
  opts: IconOptions;
  update: Mock<(opts: Partial<IconOptions>) => void>;
  destroy: Mock<() => void>;
};

let mounted: Mounted[];

/** A synchronous stand-in for a package figure: it sets tabindex=0 as Hairline does. */
function fakeIcon(id: string, behaviour: "ok" | "fails" | "unfocusable" = "ok"): IconDefinition {
  return {
    id,
    name: id.split("/")[1] ?? id,
    pack: "schloopy",
    tags: [],
    kind: "animated",
    footprint: { w: 2, h: 2 },
    calibration: { scale: 0.75, dx: 0, dy: 0 },
    mount(host, opts) {
      if (behaviour !== "unfocusable") host.setAttribute("tabindex", "0");
      host.append(document.createElementNS("http://www.w3.org/2000/svg", "svg"));
      const m: Mounted = { host, opts, update: vi.fn(), destroy: vi.fn() };
      mounted.push(m);
      if (behaviour === "fails") queueMicrotask(() => opts.onError?.(new Error("boom")));
      return { update: m.update, destroy: m.destroy };
    },
  };
}

const node = (id: string, iconId: string, x: number, y: number, extra: Partial<DiagramNode> = {}): DiagramNode => ({
  id,
  iconId,
  tile: { x, y },
  intensity: 0.5,
  play: false,
  ...extra,
});

function load(nodes: DiagramNode[], settings: Partial<Diagram["settings"]> = {}): void {
  const d = createDiagram("Test");
  useEditor.getState().loadDiagram({ ...d, nodes, settings: { ...d.settings, ...settings } });
}

const editNode = (id: string, patch: Partial<DiagramNode>) =>
  act(() => {
    useEditor.getState().dispatch((d) => ({
      ...d,
      nodes: d.nodes.map((n) => (n.id === id ? { ...n, ...patch } : n)),
    }));
  });

let prefersDark = false;

beforeEach(() => {
  mounted = [];
  prefersDark = false;
  clock.frames.clear();
  clock.setFiguresHeld.mockClear();
  window.matchMedia = vi.fn((query: string) => ({
    matches: query.includes("dark") ? prefersDark : false,
    media: query,
    onchange: null,
    addEventListener: () => {},
    removeEventListener: () => {},
    addListener: () => {},
    removeListener: () => {},
    dispatchEvent: () => false,
  })) as unknown as typeof window.matchMedia;
  registerIcons([
    fakeIcon("test/a"),
    fakeIcon("test/b"),
    fakeIcon("test/fails", "fails"),
    fakeIcon("test/plain", "unfocusable"),
  ]);
  useEditor.getState().setMode("edit");
  useEditor.getState().setInteracting(false);
});

afterEach(() => {
  cleanup();
  for (const id of ["test/a", "test/b", "test/fails", "test/plain"]) unregisterIcon(id);
  delete (window as Partial<Window>).matchMedia;
});

const nodeEls = (c: HTMLElement) => [...c.querySelectorAll<HTMLElement>("[data-node-id]")];
const hostOf = (c: HTMLElement, id: string) =>
  c.querySelector<HTMLElement>(`[data-node-id="${id}"] [data-figure-host]`);

describe("NodeLayer", () => {
  it("renders one element per node in depth order, tagged with node id, icon id and tile", () => {
    load([node("far", "test/a", 4, 0), node("near", "test/b", 0, 0), node("mid", "test/a", 0, 4)]);
    const { container } = render(<NodeLayer />);
    const els = nodeEls(container);
    expect(els.map((e) => e.dataset.nodeId)).toEqual(["near", "mid", "far"]);
    expect(els[0]?.dataset.iconId).toBe("test/b");
    expect(els[2]?.dataset.tile).toBe("4,0");
    expect(els[0]?.querySelector("svg[data-hit] polygon")).not.toBeNull();
  });

  it("mounts each figure once with the node's options, then pushes changes through update", () => {
    load([node("n1", "test/a", 0, 0, { label: "Edge router", intensity: 0.3, play: true })]);
    render(<NodeLayer />);
    expect(mounted).toHaveLength(1);
    expect(mounted[0]?.opts).toMatchObject({
      intensity: 0.3,
      play: true,
      theme: "light",
      label: "Edge router",
      interactive: false,
    });
    editNode("n1", { intensity: 0.9 });
    editNode("n1", { tile: { x: 6, y: 0 } });
    expect(mounted).toHaveLength(1);
    expect(mounted[0]?.update).toHaveBeenCalledTimes(1);
    expect(mounted[0]?.update).toHaveBeenCalledWith({ intensity: 0.9 });
  });

  it("uses the icon name as the figure's accessible label when the node has none", () => {
    load([node("n1", "test/a", 0, 0)]);
    render(<NodeLayer />);
    expect(mounted[0]?.opts.label).toBe("a");
  });

  it("plays only when the node plays and the diagram is not stilled", () => {
    load([node("n1", "test/a", 0, 0, { play: true })], { stillAll: true });
    render(<NodeLayer />);
    expect(mounted[0]?.opts.play).toBe(false);
    act(() => {
      useEditor.getState().dispatch((d) => ({ ...d, settings: { ...d.settings, stillAll: false } }));
    });
    expect(mounted[0]?.update).toHaveBeenLastCalledWith({ play: true });
  });

  it("does not stop play while interacting; it holds the figure clock instead", () => {
    load([node("n1", "test/a", 0, 0, { play: true })]);
    render(<NodeLayer />);
    expect(clock.setFiguresHeld).toHaveBeenLastCalledWith(false);
    act(() => useEditor.getState().setInteracting(true));
    expect(clock.setFiguresHeld).toHaveBeenLastCalledWith(true);
    expect(mounted[0]?.update).not.toHaveBeenCalled();
    act(() => useEditor.getState().setInteracting(false));
    expect(clock.setFiguresHeld).toHaveBeenLastCalledWith(false);
  });

  it("resolves the theme: auto follows prefers-color-scheme, explicit settings win", () => {
    prefersDark = true;
    load([node("n1", "test/a", 0, 0)]);
    render(<NodeLayer />);
    expect(mounted[0]?.opts.theme).toBe("dark");
    act(() => {
      useEditor.getState().dispatch((d) => ({ ...d, settings: { ...d.settings, theme: "light" } }));
    });
    expect(mounted[0]?.update).toHaveBeenLastCalledWith({ theme: "light" });
  });

  it("shows a placeholder with the id for an unknown icon, and mounts nothing", () => {
    load([node("n1", "gone/x", 0, 0)]);
    const { container } = render(<NodeLayer />);
    const placeholder = container.querySelector("[data-node-id='n1'] [data-placeholder]");
    expect(placeholder?.textContent).toBe("gone/x");
    expect(mounted).toHaveLength(0);
  });

  it("falls back to the placeholder when the figure reports an error", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    load([node("n1", "test/fails", 0, 0)]);
    const { container } = render(<NodeLayer />);
    await act(async () => {
      await Promise.resolve();
    });
    expect(container.querySelector("[data-node-id='n1'] [data-placeholder]")?.textContent).toBe("test/fails");
    expect(mounted[0]?.destroy).toHaveBeenCalled();
    vi.mocked(console.error).mockRestore();
  });

  it("shows the label with its full text in title, and no label element when there is none", () => {
    const long = "A very long label that will not fit under the figure";
    load([node("n1", "test/a", 0, 0, { label: long }), node("n2", "test/b", 4, 0)]);
    const { container } = render(<NodeLayer />);
    const label = container.querySelector<HTMLElement>("[data-node-id='n1'] .node__label");
    expect(label?.textContent).toBe(long);
    expect(label?.title).toBe(long);
    expect(container.querySelector("[data-node-id='n2'] .node__label")).toBeNull();
  });

  it("in edit mode the figure host takes no pointer events or focus, even after the figure sets tabindex=0", async () => {
    load([node("n1", "test/a", 0, 0)]);
    const { container } = render(<NodeLayer />);
    await act(async () => {}); // MutationObserver callbacks run as microtasks.
    const host = hostOf(container, "n1")!;
    expect(host.style.pointerEvents).toBe("none");
    expect(host.getAttribute("tabindex")).toBe("-1");
  });

  it("in view mode the figure is interactive and keeps the tabindex the figure set", async () => {
    load([node("n1", "test/a", 0, 0)]);
    const { container } = render(<NodeLayer />);
    await act(async () => {});
    act(() => useEditor.getState().setMode("view"));
    const host = hostOf(container, "n1")!;
    expect(host.style.pointerEvents).toBe("");
    expect(host.getAttribute("tabindex")).toBe("0");
    expect(mounted[0]?.update).toHaveBeenLastCalledWith({ interactive: true });
    act(() => useEditor.getState().setMode("edit"));
    expect(host.getAttribute("tabindex")).toBe("-1");
  });

  it("pins tabindex=-1 in edit mode on a figure that sets none, and removes it in view mode", async () => {
    load([node("n1", "test/plain", 0, 0)]);
    const { container } = render(<NodeLayer />);
    await act(async () => {});
    const host = hostOf(container, "n1")!;
    expect(host.getAttribute("tabindex")).toBe("-1");
    act(() => useEditor.getState().setMode("view"));
    expect(host.hasAttribute("tabindex")).toBe(false);
    act(() => useEditor.getState().setMode("edit"));
    expect(host.getAttribute("tabindex")).toBe("-1");
  });

  it("drops the per-figure layer hint for one frame after a zoom settles, then restores it", () => {
    load([node("n1", "test/a", 0, 0)]);
    const { container } = render(<NodeLayer />);
    const layer = container.querySelector<HTMLElement>(".node-layer")!;
    expect(layer.hasAttribute("data-layered")).toBe(true);

    // During the wheel burst nothing happens.
    act(() => {
      useEditor.getState().setInteracting(true);
      useEditor.getState().setView({ panX: 0, panY: 0, zoom: 2 });
    });
    expect(layer.hasAttribute("data-reraster")).toBe(false);

    // The burst ends: drop now, keep it dropped through one rendered frame, then restore.
    act(() => useEditor.getState().setInteracting(false));
    expect(layer.hasAttribute("data-reraster")).toBe(true);
    clock.flushFrame();
    expect(layer.hasAttribute("data-reraster")).toBe(true);
    clock.flushFrame();
    expect(layer.hasAttribute("data-reraster")).toBe(false);
  });

  it("does not drop the layer hint after a pan that leaves the zoom unchanged", () => {
    load([node("n1", "test/a", 0, 0)]);
    const { container } = render(<NodeLayer />);
    const layer = container.querySelector<HTMLElement>(".node-layer")!;
    act(() => {
      useEditor.getState().setInteracting(true);
      useEditor.getState().setView({ panX: 40, panY: 10, zoom: 1 });
    });
    act(() => useEditor.getState().setInteracting(false));
    expect(layer.hasAttribute("data-reraster")).toBe(false);
  });
});
