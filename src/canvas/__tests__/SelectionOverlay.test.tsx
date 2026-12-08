import { act, cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import * as commands from "../../core/commands";
import { createDiagram } from "../../core/model";
import * as registry from "../../icons/registry";
import type { IconDefinition } from "../../icons/types";
import { useEditor } from "../../store/editorStore";
import { SelectionOverlay } from "../SelectionOverlay";

const makeIcon = (id: string, w: number, h: number): IconDefinition => ({
  id,
  name: id,
  pack: "schloopy",
  tags: [],
  kind: "static",
  footprint: { w, h },
  calibration: { scale: 0.75, dx: 0, dy: 0 },
  mount: () => ({ update() {}, destroy() {} }),
});

let saved: IconDefinition[];

beforeEach(() => {
  saved = registry.allIcons();
  useEditor.getState().loadDiagram({
    ...createDiagram("Test"),
    nodes: [
      { id: "n1", iconId: "test/late", tile: { x: 0, y: 0 }, intensity: 0.5, play: false },
      { id: "n2", iconId: "test/other", tile: { x: 6, y: 0 }, intensity: 0.5, play: false },
    ],
  });
  useEditor.getState().setMode("edit");
  useEditor.getState().clearSelection();
});

afterEach(() => {
  cleanup();
  registry.unregisterIcon("test/late");
  registry.unregisterIcon("test/other");
  registry.registerIcons(saved);
  vi.restoreAllMocks();
});

describe("SelectionOverlay", () => {
  it("subscribes to the icon registry and updates selected footprints when an icon registers", () => {
    useEditor.getState().select(["n1"]);
    render(<SelectionOverlay />);

    // Default footprint before registration is 2x2 -> width = (2 + 2) * 64 = 256.
    const before = screen.getByTestId("selection-footprint");
    expect(before.getAttribute("viewBox")).toBe("0 0 256 128");

    // Register a 3x2 icon -> width = (3 + 2) * 64 = 320, height = (3 + 2) * 32 = 160.
    act(() => {
      registry.registerIcons([makeIcon("test/late", 3, 2)]);
    });
    const after = screen.getByTestId("selection-footprint");
    expect(after.getAttribute("viewBox")).toBe("0 0 320 160");
  });

  it("computes footprints only for selected items, not unselected ones", () => {
    const spy = vi.spyOn(commands, "nodeFootprint");
    render(<SelectionOverlay />);
    // Nothing selected -> zero footprint lookups.
    expect(spy).not.toHaveBeenCalled();

    act(() => {
      useEditor.getState().select(["n1"]);
    });
    expect(spy).toHaveBeenCalledTimes(1);
    expect(spy.mock.calls[0]?.[0].id).toBe("n1");
  });
});
