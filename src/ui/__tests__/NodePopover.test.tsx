import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { NodeLayer } from "../../canvas/NodeLayer";
import { createDiagram } from "../../core/model";
import { registerIcons, unregisterIcon } from "../../icons/registry";
import type { IconDefinition, IconOptions } from "../../icons/types";
import { useEditor } from "../../store/editorStore";
import { NodePopover } from "../NodePopover";

let onReads = new Map<string, (text: string) => void>();

const testIcon: IconDefinition = {
  id: "test/pop",
  name: "Signal router",
  pack: "schloopy",
  tags: [],
  kind: "animated",
  footprint: { w: 2, h: 2 },
  calibration: { scale: 0.75, dx: 0, dy: 0 },
  mount(_host: HTMLElement, opts: IconOptions) {
    if (opts.onRead) onReads.set(opts.label, opts.onRead);
    opts.onRead?.("Antennas at rest");
    return { update() {}, destroy() {} };
  },
};

beforeEach(() => {
  onReads = new Map();
  window.matchMedia = vi.fn().mockReturnValue({ matches: false, addEventListener() {}, removeEventListener() {} });
  registerIcons([testIcon]);
  const d = createDiagram("Popover test");
  useEditor.getState().loadDiagram({
    ...d,
    nodes: [
      {
        id: "n1",
        iconId: "test/pop",
        tile: { x: 0, y: 0 },
        label: "Gateway",
        description: "Terminates TLS",
        intensity: 0.5,
        play: false,
      },
      {
        id: "n2",
        iconId: "test/pop",
        tile: { x: 4, y: 0 },
        intensity: 0.5,
        play: false,
      },
    ],
  });
  useEditor.getState().setMode("view");
});

afterEach(() => {
  cleanup();
  unregisterIcon("test/pop");
});

describe("NodePopover", () => {
  it("opens on node click in view mode with label, description and live onRead text", () => {
    render(
      <>
        <NodeLayer />
        <NodePopover />
      </>,
    );
    expect(screen.queryByTestId("node-popover")).toBeNull();

    fireEvent.click(document.querySelector("[data-node-id='n1']")!);
    const pop = screen.getByTestId("node-popover");
    expect(pop.textContent).toContain("Gateway");
    expect(pop.textContent).toContain("Terminates TLS");
    expect(screen.getByTestId("node-popover-readout").textContent).toBe("Antennas at rest");

    // Live onRead update refreshes the popover readout without remounting.
    act(() => onReads.get("Gateway")?.("Antennas aimed east"));
    expect(screen.getByTestId("node-popover-readout").textContent).toBe("Antennas aimed east");
  });

  it("falls back to icon name when node has no label, and closes on Escape or edit mode", () => {
    render(
      <>
        <NodeLayer />
        <NodePopover />
      </>,
    );
    fireEvent.click(document.querySelector("[data-node-id='n2']")!);
    expect(screen.getByTestId("node-popover").textContent).toContain("Signal router");

    fireEvent.keyDown(window, { key: "Escape" });
    expect(screen.queryByTestId("node-popover")).toBeNull();

    fireEvent.click(document.querySelector("[data-node-id='n1']")!);
    expect(screen.getByTestId("node-popover")).toBeTruthy();

    act(() => useEditor.getState().setMode("edit"));
    expect(screen.queryByTestId("node-popover")).toBeNull();
  });

  it("does not open in edit mode", () => {
    act(() => useEditor.getState().setMode("edit"));
    render(
      <>
        <NodeLayer />
        <NodePopover />
      </>,
    );
    fireEvent.click(document.querySelector("[data-node-id='n1']")!);
    expect(screen.queryByTestId("node-popover")).toBeNull();
  });

  it("closes automatically when loadDiagram switches diagrams", () => {
    render(
      <>
        <NodeLayer />
        <NodePopover />
      </>,
    );
    fireEvent.click(document.querySelector("[data-node-id='n1']")!);
    expect(screen.getByTestId("node-popover")).toBeTruthy();

    act(() =>
      useEditor.getState().loadDiagram({
        ...createDiagram("Second"),
        nodes: [
          {
            id: "n1",
            iconId: "test/pop",
            tile: { x: 0, y: 0 },
            label: "Other Gateway",
            intensity: 0.5,
            play: false,
          },
        ],
      }),
    );
    expect(screen.queryByTestId("node-popover")).toBeNull();
  });
});
