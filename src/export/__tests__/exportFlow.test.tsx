import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { addNode, setTitle } from "../../core/commands";
import { createDiagram } from "../../core/model";
import { NodeLayer } from "../../canvas/NodeLayer";
import { Viewport } from "../../canvas/Viewport";
import { useExportRest } from "../../canvas/nodeRuntime";
import { registerIcons, unregisterIcon } from "../../icons/registry";
import type { IconDefinition, IconOptions } from "../../icons/types";
import * as files from "../../persistence/files";
import { useEditor } from "../../store/editorStore";
import { ExportDialog, useExportDialog } from "../../ui/ExportDialog";
import { Toolbar } from "../../ui/Toolbar";
import { useToast } from "../../ui/toastStore";
import { svgToPngBlob } from "../png";

const editor = () => useEditor.getState();

let lastUpdatedOpts: Partial<IconOptions> | null = null;

function playingIcon(id: string): IconDefinition {
  return {
    id,
    name: "Router",
    pack: "hairline",
    tags: [],
    kind: "animated",
    footprint: { w: 2, h: 2 },
    calibration: { scale: 0.75, dx: 0, dy: 0 },
    mount(host) {
      const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
      svg.setAttribute("viewBox", "0 0 400 320");
      host.appendChild(svg);
      return {
        update(opts) {
          lastUpdatedOpts = opts;
        },
        destroy() {},
      };
    },
  };
}

beforeEach(() => {
  lastUpdatedOpts = null;
  window.matchMedia = vi.fn().mockReturnValue({
    matches: false,
    addEventListener() {},
    removeEventListener() {},
  });
  useToast.getState().clear();
  useExportDialog.getState().closeDialog();
  useExportRest.getState().setExportRest(false);
  registerIcons([playingIcon("test/play-router")]);
  editor().loadDiagram(createDiagram("My AWS: prod"));
  editor().setMode("edit");
  editor().setTool("select");
});

afterEach(() => {
  cleanup();
  unregisterIcon("test/play-router");
  useToast.getState().clear();
  useExportDialog.getState().closeDialog();
  useExportRest.getState().setExportRest(false);
  vi.restoreAllMocks();
});

describe("svgToPngBlob", () => {
  it("renders the serialized SVG onto a scaled canvas and resolves a PNG blob", async () => {
    const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    svg.setAttribute("xmlns", "http://www.w3.org/2000/svg");
    svg.setAttribute("viewBox", "0 0 200 100");
    svg.setAttribute("width", "200");
    svg.setAttribute("height", "100");

    const scaleSpy = vi.fn();
    const drawImageSpy = vi.fn();
    let capturedCanvasWidth = 0;
    let capturedCanvasHeight = 0;

    const origCreateElement = document.createElement.bind(document);
    vi.spyOn(document, "createElement").mockImplementation((tagName: string) => {
      const el = origCreateElement(tagName);
      if (tagName.toLowerCase() === "canvas") {
        const canvas = el as HTMLCanvasElement;
        vi.spyOn(canvas, "getContext").mockReturnValue({
          scale: scaleSpy,
          drawImage: drawImageSpy,
        } as unknown as CanvasRenderingContext2D);
        vi.spyOn(canvas, "toBlob").mockImplementation((cb) => {
          capturedCanvasWidth = canvas.width;
          capturedCanvasHeight = canvas.height;
          cb(new Blob([new Uint8Array([137, 80, 78, 71])], { type: "image/png" }));
        });
      }
      return el;
    });

    const origImage = window.Image;
    let capturedSrc = "";
    class FakeImage {
      width = 0;
      height = 0;
      onload: (() => void) | null = null;
      onerror: (() => void) | null = null;
      set src(value: string) {
        capturedSrc = value;
        queueMicrotask(() => this.onload?.());
      }
    }
    window.Image = FakeImage as unknown as typeof Image;

    try {
      const blob = await svgToPngBlob(svg, 2);
      expect(blob.type).toBe("image/png");
      expect(capturedSrc.startsWith("data:image/svg+xml;charset=utf-8,")).toBe(true);
      expect(capturedCanvasWidth).toBe(400);
      expect(capturedCanvasHeight).toBe(200);
      expect(scaleSpy).toHaveBeenCalledWith(2, 2);
      expect(drawImageSpy).toHaveBeenCalledWith(expect.any(FakeImage), 0, 0, 200, 100);
    } finally {
      window.Image = origImage;
    }
  });
});

describe("ExportDialog and export flow", () => {
  it("opens from File -> Export image, disables Selection when nothing is selected, and dismisses on Escape or backdrop click", async () => {
    const user = userEvent.setup();
    render(
      <>
        <Toolbar />
        <ExportDialog />
      </>,
    );

    await user.click(screen.getByRole("button", { name: "File" }));
    const exportItem = screen.getByRole("menuitem", { name: "Export image" }) as HTMLButtonElement;
    expect(exportItem.disabled).toBe(false);
    await user.click(exportItem);

    const dialog = screen.getByRole("dialog", { name: "Export image" });
    expect(dialog).toBeTruthy();
    expect((screen.getByRole("button", { name: "Selection" }) as HTMLButtonElement).disabled).toBe(true);

    // Escape dismisses without exporting.
    await user.keyboard("{Escape}");
    expect(screen.queryByRole("dialog", { name: "Export image" })).toBeNull();

    // Backdrop click also dismisses.
    act(() => useExportDialog.getState().openDialog());
    const backdrop = screen.getByRole("dialog", { name: "Export image" }).parentElement!;
    fireEvent.pointerDown(backdrop, { target: backdrop });
    expect(screen.queryByRole("dialog", { name: "Export image" })).toBeNull();
  });

  it("pauses playing figures via exportRest for two frames without mutating undo history, downloads <slug>.svg, restores play, and toasts", async () => {
    const user = userEvent.setup();
    const downloadSpy = vi.spyOn(files, "triggerBlobDownload").mockImplementation(() => {});

    let nodeId = "";
    act(() => {
      editor().dispatch((d, ctx) => {
        const added = addNode(d, ctx, { iconId: "test/play-router", tile: { x: 0, y: 0 }, label: "Edge" })!;
        nodeId = added.id;
        return {
          ...added.diagram,
          nodes: added.diagram.nodes.map((n) => (n.id === nodeId ? { ...n, play: true } : n)),
        };
      });
      editor().dispatch((d) => setTitle(d, "My AWS: prod"));
    });
    const pastLenBefore = editor().history.past.length;

    render(
      <>
        <Toolbar />
        <div data-testid="world">
          <NodeLayer />
        </div>
        <ExportDialog />
      </>,
    );

    await user.click(screen.getByRole("button", { name: "File" }));
    await user.click(screen.getByRole("menuitem", { name: "Export image" }));

    await user.click(screen.getByRole("button", { name: "SVG" }));
    await user.click(screen.getByRole("button", { name: "Export" }));

    await waitFor(() => expect(downloadSpy).toHaveBeenCalledTimes(1));
    const [blob, filename] = downloadSpy.mock.calls[0]!;
    expect(filename).toBe("my-aws-prod.svg");
    const svgText = await blob.text();
    expect(svgText).toContain("<svg");
    expect(svgText).toContain("Edge");
    expect(svgText).not.toMatch(/\bclass=/);

    // Restored play without touching undo history.
    expect(useExportRest.getState().exportRest).toBe(false);
    expect(editor().history.past).toHaveLength(pastLenBefore);
    expect(editor().history.present.nodes[0]?.play).toBe(true);
    expect(lastUpdatedOpts).toEqual({ play: true });
    expect(useToast.getState().toasts[0]?.message).toBe("Exported my-aws-prod.svg");
    expect(screen.queryByRole("dialog", { name: "Export image" })).toBeNull();
  });

  it("traps Tab even when focus moves outside buttons, blocks Space canvas pan, and restores focus on close", async () => {
    const user = userEvent.setup();
    render(
      <>
        <Viewport />
        <Toolbar />
        <ExportDialog />
      </>,
    );

    const fileTrigger = screen.getByRole("button", { name: "File" });
    await user.click(fileTrigger);
    await user.click(screen.getByRole("menuitem", { name: "Export image" }));

    const svgBtn = screen.getByRole("button", { name: "SVG" });
    const exportBtn = screen.getByRole("button", { name: "Export" });
    expect(document.activeElement).toBe(svgBtn);

    // Shift+Tab from first wraps to last; Tab from last wraps to first.
    fireEvent.keyDown(svgBtn, { key: "Tab", shiftKey: true });
    expect(document.activeElement).toBe(exportBtn);
    fireEvent.keyDown(exportBtn, { key: "Tab" });
    expect(document.activeElement).toBe(svgBtn);

    // Clicking disabled Selection button or dialog body drops activeElement to body; Tab/Shift+Tab pull back inside.
    svgBtn.blur();
    expect(document.activeElement).toBe(document.body);
    fireEvent.keyDown(document.body, { key: "Tab" });
    expect(document.activeElement).toBe(svgBtn);

    svgBtn.blur();
    fireEvent.keyDown(document.body, { key: "Tab", shiftKey: true });
    expect(document.activeElement).toBe(exportBtn);

    // Space when activeElement is outside a button does NOT activate Viewport pan mode.
    exportBtn.blur();
    fireEvent.keyDown(document.body, { key: " ", code: "Space" });
    expect(screen.getByTestId("canvas").getAttribute("data-cursor")).toBeNull();
    fireEvent.keyUp(document.body, { key: " ", code: "Space" });

    // Cancel restores focus to the File trigger button.
    await user.click(screen.getByRole("button", { name: "Cancel" }));
    expect(screen.queryByRole("dialog", { name: "Export image" })).toBeNull();
    expect(document.activeElement).toBe(fileTrigger);
  });
});
