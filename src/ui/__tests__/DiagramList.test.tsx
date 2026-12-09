import "fake-indexeddb/auto";
import { deleteDB } from "idb";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Viewport } from "../../canvas/Viewport";
import { addNode } from "../../core/commands";
import { createDiagram } from "../../core/model";
import {
  resetPersistenceForTests,
  startPersistence,
  usePersistence,
} from "../../persistence/persistenceStore";
import { useEditor } from "../../store/editorStore";
import { DiagramList } from "../DiagramList";
import { STORAGE_UNAVAILABLE_MESSAGE, StorageBanner, TAB_CONFLICT_MESSAGE } from "../StorageBanner";
import { Toolbar } from "../Toolbar";
import { useShortcuts } from "../useShortcuts";

const editor = () => useEditor.getState();

let stopPersistence: (() => void) | null = null;

function Host() {
  useShortcuts();
  return (
    <>
      <Toolbar />
      <StorageBanner />
      <DiagramList />
    </>
  );
}

beforeEach(() => {
  window.matchMedia = vi.fn().mockReturnValue({ matches: false, addEventListener() {}, removeEventListener() {} });
  localStorage.clear();
  resetPersistenceForTests();
  const initial = createDiagram("Untitled diagram");
  editor().loadDiagram(initial);
  editor().setMode("edit");
  editor().setTool("select");
  stopPersistence = startPersistence({ bootDiagram: initial, autosaveDelayMs: 50 });
});

afterEach(async () => {
  cleanup();
  stopPersistence?.();
  stopPersistence = null;
  resetPersistenceForTests();
  await deleteDB("schloopy");
  localStorage.clear();
  vi.restoreAllMocks();
});

describe("DiagramList and StorageBanner", () => {
  it("creates, switches, renames, duplicates, and deletes the last diagram back to a fresh Untitled diagram", async () => {
    const user = userEvent.setup();
    render(<Host />);

    await waitFor(() => expect(usePersistence.getState().ready).toBe(true));
    const firstId = editor().history.present.id;

    // Add a node to the first diagram, then immediately create a new diagram (must flush first).
    act(() => {
      editor().dispatch((d, ctx) => addNode(d, ctx, { iconId: "hairline/router", tile: { x: 0, y: 0 } })!.diagram);
    });

    await user.click(screen.getByTestId("diagrams-button"));
    expect(screen.getByRole("complementary", { name: "Diagrams" })).toBeTruthy();

    await user.click(screen.getByRole("button", { name: "New diagram" }));
    await waitFor(() => expect(editor().history.present.id).not.toBe(firstId));
    expect(editor().history.present.nodes).toHaveLength(0);
    // Drawer closes after creating a new diagram.
    expect(screen.queryByRole("complementary", { name: "Diagrams" })).toBeNull();

    const secondId = editor().history.present.id;

    // Switch back to the first diagram and confirm its node was flushed and restored.
    await user.click(screen.getByTestId("diagrams-button"));
    const rows = screen.getAllByRole("button", { name: "Untitled diagram" });
    expect(rows).toHaveLength(2);

    const firstRow = document.querySelector(`[data-diagram-id="${firstId}"] button.diagram-list__item-btn`) as HTMLButtonElement;
    await user.click(firstRow);
    await waitFor(() => expect(editor().history.present.id).toBe(firstId));
    expect(editor().history.present.nodes).toHaveLength(1);

    // Reopen drawer, rename first diagram, and verify Escape during rename cancels without closing drawer.
    await user.click(screen.getByTestId("diagrams-button"));
    const firstMore = document.querySelector(`[data-diagram-id="${firstId}"] button.diagram-list__more-btn`) as HTMLButtonElement;
    await user.click(firstMore);
    await user.click(screen.getByRole("menuitem", { name: "Rename" }));
    const renameInput = screen.getByLabelText("Rename diagram");
    await user.type(renameInput, " discarded{Escape}");
    expect(editor().history.present.title).toBe("Untitled diagram");
    expect(screen.getByRole("complementary", { name: "Diagrams" })).toBeTruthy();

    await user.click(firstMore);
    await user.click(screen.getByRole("menuitem", { name: "Rename" }));
    const renameInput2 = screen.getByLabelText("Rename diagram");
    await user.clear(renameInput2);
    await user.type(renameInput2, "Alpha{Enter}");
    await waitFor(() => expect(editor().history.present.title).toBe("Alpha"));

    // Duplicate Alpha.
    await user.click(screen.getByRole("button", { name: "Actions for Alpha" }));
    await user.click(screen.getByRole("menuitem", { name: "Duplicate" }));
    await waitFor(() => expect(editor().history.present.title).toBe("Alpha copy"));
    expect(editor().history.present.nodes).toHaveLength(1);

    // Cancel delete via Escape leaves diagram intact.
    await user.click(screen.getByRole("button", { name: "Actions for Alpha copy" }));
    await user.click(screen.getByRole("menuitem", { name: "Delete diagram" }));
    expect(screen.getByRole("dialog", { name: "Delete diagram?" })).toBeTruthy();
    await user.keyboard("{Escape}");
    expect(screen.queryByRole("dialog", { name: "Delete diagram?" })).toBeNull();
    expect(editor().history.present.title).toBe("Alpha copy");

    // Delete all 3 diagrams; deleting the final one opens a fresh "Untitled diagram".
    for (const title of ["Alpha copy", "Alpha", "Untitled diagram"]) {
      await user.click(screen.getByRole("button", { name: `Actions for ${title}` }));
      await user.click(screen.getByRole("menuitem", { name: "Delete diagram" }));
      await user.click(screen.getByRole("button", { name: "Delete diagram" }));
      await waitFor(() => expect(screen.queryByRole("dialog", { name: "Delete diagram?" })).toBeNull());
    }

    await waitFor(() => {
      const present = editor().history.present;
      expect(present.title).toBe("Untitled diagram");
      expect(present.id).not.toBe(firstId);
      expect(present.id).not.toBe(secondId);
      expect(present.nodes).toHaveLength(0);
    });
  });

  it("closes the Diagrams drawer when switching to View mode", async () => {
    const user = userEvent.setup();
    render(<Host />);
    await waitFor(() => expect(usePersistence.getState().ready).toBe(true));

    await user.click(screen.getByTestId("diagrams-button"));
    expect(screen.getByRole("complementary", { name: "Diagrams" })).toBeTruthy();

    await user.click(screen.getByRole("button", { name: "View" }));
    expect(screen.queryByRole("complementary", { name: "Diagrams" })).toBeNull();
  });

  it("shows the storage error banner when putDiagram fails (quota exceeded)", async () => {
    render(<Host />);
    await waitFor(() => expect(usePersistence.getState().ready).toBe(true));

    const db = usePersistence.getState().db!;
    vi.spyOn(db, "putDiagram").mockRejectedValueOnce(new DOMException("Quota exceeded", "QuotaExceededError"));

    act(() => {
      editor().dispatch((d, ctx) => addNode(d, ctx, { iconId: "hairline/router", tile: { x: 1, y: 1 } })!.diagram);
    });

    await waitFor(() => {
      expect(screen.getByText(STORAGE_UNAVAILABLE_MESSAGE)).toBeTruthy();
    });
  });

  it("shows the conflict banner and reloads latest state when clicking Reload", async () => {
    const user = userEvent.setup();
    render(<Host />);
    await waitFor(() => expect(usePersistence.getState().ready).toBe(true));

    const db = usePersistence.getState().db!;
    const current = editor().history.present;
    const remoteDiagram = { ...current, title: "Updated remotely" };
    const updatedAt = await db.putDiagram(remoteDiagram);

    act(() => {
      usePersistence.setState({ conflict: { id: current.id, updatedAt } });
    });

    expect(screen.getByText(TAB_CONFLICT_MESSAGE)).toBeTruthy();
    await user.click(screen.getByRole("button", { name: "Reload" }));

    await waitFor(() => {
      expect(editor().history.present.title).toBe("Updated remotely");
      expect(screen.queryByText(TAB_CONFLICT_MESSAGE)).toBeNull();
    });
  });

  it("isolates shortcuts inside the row Actions menu, traps Tab and blocks Space pan in DeleteConfirmDialog, and restores focus on cancel", async () => {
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

    render(
      <>
        <Viewport />
        <Host />
      </>,
    );
    await waitFor(() => expect(usePersistence.getState().ready).toBe(true));

    await user.click(screen.getByTestId("diagrams-button"));
    const actionsTrigger = screen.getByRole("button", { name: "Actions for Untitled diagram" });
    await user.click(actionsTrigger);
    expect(screen.getByRole("menu", { name: "Actions for Untitled diagram" })).toBeTruthy();

    // Shortcuts inside the open row menu must not delete/nudge the selected node or switch tools.
    await user.keyboard("{ArrowLeft}{ArrowRight}{Delete}{Backspace}c");
    expect(editor().history.present.nodes).toHaveLength(1);
    expect(editor().history.present.nodes[0]!.tile).toEqual({ x: 2, y: 2 });
    expect(editor().tool).toBe("select");

    // Open DeleteConfirmDialog from row menu.
    await user.click(screen.getByRole("menuitem", { name: "Delete diagram" }));
    const cancelBtn = screen.getByRole("button", { name: "Cancel" });
    const confirmBtn = screen.getByRole("button", { name: "Delete diagram" });
    expect(document.activeElement).toBe(cancelBtn);

    // Shift+Tab from first button wraps to last; Tab from last wraps to first.
    fireEvent.keyDown(cancelBtn, { key: "Tab", shiftKey: true });
    expect(document.activeElement).toBe(confirmBtn);
    fireEvent.keyDown(confirmBtn, { key: "Tab" });
    expect(document.activeElement).toBe(cancelBtn);

    // If focus leaves buttons (e.g. clicking modal heading -> body), Tab pulls focus back into modal.
    cancelBtn.blur();
    expect(document.activeElement).toBe(document.body);
    fireEvent.keyDown(document.body, { key: "Tab" });
    expect(document.activeElement).toBe(cancelBtn);

    // Space when focus is outside a button must NOT activate canvas pan mode behind the modal.
    cancelBtn.blur();
    fireEvent.keyDown(document.body, { key: " ", code: "Space" });
    expect(screen.getByTestId("canvas").getAttribute("data-cursor")).toBeNull();
    fireEvent.keyUp(document.body, { key: " ", code: "Space" });

    // Cancel restores focus to the row Actions trigger button.
    await user.click(cancelBtn);
    expect(screen.queryByRole("dialog", { name: "Delete diagram?" })).toBeNull();
    expect(document.activeElement).toBe(actionsTrigger);
  });

  it("handles mid-session IndexedDB read errors cleanly and clears stuck conflict state", async () => {
    render(<Host />);
    await waitFor(() => expect(usePersistence.getState().ready).toBe(true));

    const db = usePersistence.getState().db!;
    const currentId = editor().history.present.id;
    const other = createDiagram("Other");
    await db.putDiagram(other);

    // openDiagram read failure sets storageError without rejecting.
    vi.spyOn(db, "getDiagram").mockRejectedValueOnce(new Error("read failed"));
    await usePersistence.getState().openDiagram(other.id);
    expect(usePersistence.getState().storageError).toBe(true);

    // renameDiagram read failure sets storageError without rejecting.
    usePersistence.setState({ storageError: false });
    vi.spyOn(db, "getDiagram").mockRejectedValueOnce(new Error("read failed"));
    await usePersistence.getState().renameDiagram(other.id, "Renamed");
    expect(usePersistence.getState().storageError).toBe(true);

    // duplicateDiagram read failure sets storageError without rejecting.
    usePersistence.setState({ storageError: false });
    vi.spyOn(db, "getDiagram").mockRejectedValueOnce(new Error("read failed"));
    await usePersistence.getState().duplicateDiagram(other.id);
    expect(usePersistence.getState().storageError).toBe(true);

    // reloadConflictedDiagram read failure sets storageError and clears conflict so banner does not stick.
    usePersistence.setState({ storageError: false, conflict: { id: currentId, updatedAt: Date.now() + 1000 } });
    vi.spyOn(db, "getDiagram").mockRejectedValueOnce(new Error("read failed"));
    await usePersistence.getState().reloadConflictedDiagram();
    expect(usePersistence.getState().storageError).toBe(true);
    expect(usePersistence.getState().conflict).toBeNull();

    // deleteDiagram fallback loop read failure sets storageError and falls back to fresh diagram without rejecting.
    usePersistence.setState({ storageError: false });
    vi.spyOn(db, "getDiagram").mockRejectedValueOnce(new Error("read failed"));
    await usePersistence.getState().deleteDiagram(currentId);
    expect(usePersistence.getState().storageError).toBe(true);
    expect(editor().history.present.id).not.toBe(currentId);
  });
});
