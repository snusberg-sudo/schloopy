import "fake-indexeddb/auto";
import { deleteDB } from "idb";
import { act, cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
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
});
