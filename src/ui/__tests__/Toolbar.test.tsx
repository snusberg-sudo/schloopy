import { act, cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { addNode, setTitle } from "../../core/commands";
import { createDiagram } from "../../core/model";
import { useEditor } from "../../store/editorStore";
import * as files from "../../persistence/files";
import { resetPersistenceForTests } from "../../persistence/persistenceStore";
import { useToast } from "../toastStore";
import { Toolbar } from "../Toolbar";
import { useShortcuts } from "../useShortcuts";
import { ZoomControl } from "../ZoomControl";

const editor = () => useEditor.getState();

beforeEach(() => {
  window.matchMedia = vi.fn().mockReturnValue({ matches: false, addEventListener() {}, removeEventListener() {} });
  resetPersistenceForTests();
  useToast.getState().clear();
  editor().loadDiagram(createDiagram("Untitled diagram"));
  editor().setMode("edit");
  editor().setTool("select");
});

afterEach(() => {
  useToast.getState().clear();
  vi.restoreAllMocks();
  cleanup();
});

describe("Toolbar", () => {
  it("edits diagram title on Enter/blur and reverts on Escape", async () => {
    const user = userEvent.setup();
    render(<Toolbar />);
    const input = screen.getByLabelText("Diagram title") as HTMLInputElement;
    expect(input.value).toBe("Untitled diagram");

    await user.clear(input);
    await user.type(input, "Payments{Enter}");
    expect(editor().history.present.title).toBe("Payments");
    expect(editor().history.past).toHaveLength(1);

    await user.click(input);
    await user.type(input, " draft");
    await user.keyboard("{Escape}");
    expect(input.value).toBe("Payments");
    expect(editor().history.past).toHaveLength(1);
  });

  it("switches active tool and drives undo/redo disabled state", async () => {
    const user = userEvent.setup();
    render(<Toolbar />);

    const selectBtn = screen.getByRole("button", { name: "Select" });
    const connectBtn = screen.getByRole("button", { name: "Connect" });
    expect(selectBtn.getAttribute("aria-pressed")).toBe("true");
    await user.click(connectBtn);
    expect(editor().tool).toBe("connect");
    expect(connectBtn.getAttribute("aria-pressed")).toBe("true");

    const undoBtn = screen.getByRole("button", { name: "Undo" }) as HTMLButtonElement;
    const redoBtn = screen.getByRole("button", { name: "Redo" }) as HTMLButtonElement;
    expect(undoBtn.disabled).toBe(true);
    expect(redoBtn.disabled).toBe(true);

    act(() => {
      editor().dispatch((d) => setTitle(d, "Changed"));
    });
    expect(undoBtn.disabled).toBe(false);
    await user.click(undoBtn);
    expect(editor().history.present.title).toBe("Untitled diagram");
    expect(redoBtn.disabled).toBe(false);
    await user.click(redoBtn);
    expect(editor().history.present.title).toBe("Changed");
  });

  it("toggles Still all as an undoable setting", async () => {
    const user = userEvent.setup();
    render(<Toolbar />);
    const btn = screen.getByRole("button", { name: "Still all" });
    expect(btn.getAttribute("aria-pressed")).toBe("false");
    await user.click(btn);
    expect(editor().history.present.settings.stillAll).toBe(true);
    expect(editor().history.past).toHaveLength(1);
    act(() => editor().undo());
    expect(editor().history.present.settings.stillAll).toBe(false);
  });

  it("shrinks to read-only title, mode toggle and theme menu in view mode", async () => {
    const user = userEvent.setup();
    render(<Toolbar />);
    await user.click(screen.getByRole("button", { name: "View" }));
    expect(editor().mode).toBe("view");
    expect(screen.getByTestId("toolbar-title").textContent).toBe("Untitled diagram");
    expect(screen.queryByLabelText("Diagram title")).toBeNull();
    expect(screen.queryByRole("button", { name: "Select" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Undo" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Still all" })).toBeNull();
    expect(screen.queryByRole("button", { name: "File" })).toBeNull();
    expect(screen.getByRole("button", { name: "Theme" })).toBeTruthy();
  });

  it("opens Theme menu, sets settings.theme, and closes on Escape", async () => {
    const user = userEvent.setup();
    render(<Toolbar />);
    const trigger = screen.getByRole("button", { name: "Theme" });
    await user.click(trigger);
    expect(trigger.getAttribute("aria-expanded")).toBe("true");
    await user.click(screen.getByRole("menuitemradio", { name: "Dark" }));
    expect(editor().history.present.settings.theme).toBe("dark");
    expect(trigger.getAttribute("aria-expanded")).toBe("false");

    await user.click(trigger);
    await user.keyboard("{Escape}");
    expect(trigger.getAttribute("aria-expanded")).toBe("false");
  });

  it("opens and closes the File menu with Import SVG enabled and Export image disabled", async () => {
    const user = userEvent.setup();
    render(<Toolbar />);
    const trigger = screen.getByRole("button", { name: "File" });
    await user.click(trigger);
    expect(screen.getByRole("menu", { name: "File" })).toBeTruthy();
    expect((screen.getByRole("menuitem", { name: "Save to file" }) as HTMLButtonElement).disabled).toBe(false);
    expect((screen.getByRole("menuitem", { name: "Open file…" }) as HTMLButtonElement).disabled).toBe(false);
    expect((screen.getByRole("menuitem", { name: "Import SVG" }) as HTMLButtonElement).disabled).toBe(false);
    expect((screen.getByRole("menuitem", { name: "Export image" }) as HTMLButtonElement).disabled).toBe(true);
    await user.keyboard("{Escape}");
    expect(screen.queryByRole("menu", { name: "File" })).toBeNull();
  });

  it("saves the active diagram with current view and shows a confirmation toast", async () => {
    const user = userEvent.setup();
    const downloadSpy = vi.spyOn(files, "triggerBlobDownload").mockImplementation(() => {});

    act(() => {
      editor().dispatch((d) => setTitle(d, "My AWS: prod"));
      editor().setView({ panX: 12, panY: 34, zoom: 1.5 });
    });

    render(<Toolbar />);
    await user.click(screen.getByRole("button", { name: "File" }));
    await user.click(screen.getByRole("menuitem", { name: "Save to file" }));

    expect(screen.queryByRole("menu", { name: "File" })).toBeNull();
    expect(downloadSpy).toHaveBeenCalledTimes(1);
    const [blob, name] = downloadSpy.mock.calls[0]!;
    expect(name).toBe("my-aws-prod.schloopy.json");
    const parsed = JSON.parse(await blob.text());
    expect(parsed.title).toBe("My AWS: prod");
    expect(parsed.view).toEqual({ panX: 12, panY: 34, zoom: 1.5 });

    expect(useToast.getState().toasts).toHaveLength(1);
    expect(useToast.getState().toasts[0]?.message).toBe("Saved to my-aws-prod.schloopy.json");
  });

  it("navigating an open Theme menu with ArrowDown/ArrowUp does not move a selected canvas node", async () => {
    const user = userEvent.setup();
    let nodeId = "";
    act(() => {
      editor().dispatch((d, ctx) => {
        const added = addNode(d, ctx, { iconId: "hairline/router", tile: { x: 2, y: 2 } })!;
        nodeId = added.id;
        return added.diagram;
      });
      editor().select([nodeId]);
    });

    function Host() {
      useShortcuts();
      return <Toolbar />;
    }

    render(<Host />);
    await user.click(screen.getByRole("button", { name: "Theme" }));
    expect(document.activeElement).toBe(screen.getByRole("menuitemradio", { name: "Auto" }));

    await user.keyboard("{ArrowDown}");
    expect(document.activeElement).toBe(screen.getByRole("menuitemradio", { name: "Light" }));
    expect(editor().history.present.nodes[0]!.tile).toEqual({ x: 2, y: 2 });

    await user.keyboard("{ArrowUp}");
    expect(document.activeElement).toBe(screen.getByRole("menuitemradio", { name: "Auto" }));
    expect(editor().history.present.nodes[0]!.tile).toEqual({ x: 2, y: 2 });
  });
});

describe("ZoomControl", () => {
  it("steps zoom in and out and resets to 100%", async () => {
    const user = userEvent.setup();
    render(<ZoomControl />);
    const reset = screen.getByRole("button", { name: "Reset zoom" });
    expect(reset.textContent).toBe("100%");

    await user.click(screen.getByRole("button", { name: "Zoom in" }));
    expect(editor().view.zoom).toBeGreaterThan(1);

    await user.click(reset);
    expect(editor().view.zoom).toBe(1);
    expect(reset.textContent).toBe("100%");

    await user.click(screen.getByRole("button", { name: "Zoom out" }));
    expect(editor().view.zoom).toBeLessThan(1);
  });
});
