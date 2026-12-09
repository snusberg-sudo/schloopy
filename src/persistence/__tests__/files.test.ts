import "fake-indexeddb/auto";
import { deleteDB } from "idb";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { addConnector, addNode, addText, addZone } from "../../core/commands";
import { createDiagram, type Diagram } from "../../core/model";
import { useEditor } from "../../store/editorStore";
import { LAST_DIAGRAM_KEY, openLocalDb } from "../db";
import { diagramToBlob, fileName, readDiagramFile, titleSlug } from "../files";
import { resetPersistenceForTests, startPersistence, usePersistence } from "../persistenceStore";

async function waitForReady(): Promise<void> {
  for (let i = 0; i < 100; i++) {
    if (usePersistence.getState().ready) return;
    await new Promise((r) => setTimeout(r, 10));
  }
  throw new Error("Timed out waiting for persistence to be ready");
}

function makeRichDiagram(): Diagram {
  let d = createDiagram("My AWS: prod");
  const ctx = {
    footprintOf: () => ({ w: 2, h: 2 }),
  };
  const a = addNode(d, ctx, { iconId: "hairline/router", tile: { x: 0, y: 0 }, label: "Edge" })!;
  d = a.diagram;
  const b = addNode(d, ctx, { iconId: "hairline/cabinet", tile: { x: 4, y: 0 }, label: "App" })!;
  d = b.diagram;
  const c = addConnector(d, a.id, b.id)!;
  d = c.diagram;
  const z = addZone(d, { x: -1, y: -1 }, { x: 6, y: 3 });
  d = z.diagram;
  const t = addText(d, { x: 2, y: 5 }, "Notes");
  d = t.diagram;
  return {
    ...d,
    settings: { theme: "dark", stillAll: true },
    view: { panX: 42, panY: -18, zoom: 1.25 },
  };
}

let stopPersistence: (() => void) | null = null;

beforeEach(() => {
  resetPersistenceForTests();
  localStorage.clear();
  useEditor.getState().loadDiagram(createDiagram("Untitled diagram"));
});

afterEach(async () => {
  stopPersistence?.();
  stopPersistence = null;
  resetPersistenceForTests();
  await deleteDB("schloopy");
  localStorage.clear();
  vi.restoreAllMocks();
});

describe("titleSlug and fileName", () => {
  it("normalizes title into a safe lowercase slug with diagram fallback", () => {
    expect(titleSlug("My AWS: prod")).toBe("my-aws-prod");
    expect(titleSlug("  Hello---World!  ")).toBe("hello-world");
    expect(titleSlug("")).toBe("diagram");
    expect(titleSlug("!!! :::")).toBe("diagram");
  });

  it("normalizes title into a lowercase slug with .schloopy.json extension", () => {
    expect(fileName("My AWS: prod")).toBe("my-aws-prod.schloopy.json");
    expect(fileName("  Hello---World!  ")).toBe("hello-world.schloopy.json");
    expect(fileName("System v2.1 (EU)")).toBe("system-v2-1-eu.schloopy.json");
  });

  it("falls back to diagram.schloopy.json when title has no alphanumerics", () => {
    expect(fileName("")).toBe("diagram.schloopy.json");
    expect(fileName("   ")).toBe("diagram.schloopy.json");
    expect(fileName("!!! :::")).toBe("diagram.schloopy.json");
  });
});

describe("diagramToBlob and readDiagramFile", () => {
  it("serializes pretty JSON with application/json type and round-trips cleanly", async () => {
    const diagram = makeRichDiagram();
    const blob = diagramToBlob(diagram);

    expect(blob.type).toBe("application/json");
    const rawText = await blob.text();
    expect(rawText).toBe(JSON.stringify(diagram, null, 2));

    const file = new File([blob], fileName(diagram.title), { type: blob.type });
    const result = await readDiagramFile(file);
    expect(result).toEqual({ ok: true, diagram, warnings: [] });
  });

  it("returns Not a Schloopy diagram file for invalid JSON", async () => {
    const file = new File(["not valid { json"], "garbage.json", { type: "application/json" });
    const result = await readDiagramFile(file);
    expect(result).toEqual({ ok: false, error: "Not a Schloopy diagram file" });
  });

  it("returns schema validation error for non-diagram JSON objects", async () => {
    const file = new File([JSON.stringify({ hello: "world" })], "other.json", { type: "application/json" });
    const result = await readDiagramFile(file);
    expect(result.ok).toBe(false);
  });

  it("returns warnings when a file contains a dangling connector", async () => {
    const base = createDiagram("Dangling");
    const broken: Diagram = {
      ...base,
      connectors: [
        {
          id: "conn-1",
          from: { nodeId: "missing-a" },
          to: { nodeId: "missing-b" },
          waypoints: [],
          style: "solid",
          flow: "none",
        },
      ],
    };
    const file = new File([diagramToBlob(broken)], "dangling.schloopy.json", { type: "application/json" });
    const result = await readDiagramFile(file);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.diagram.connectors).toEqual([]);
    expect(result.warnings).toHaveLength(1);
    expect(result.warnings[0]).toContain("conn-1");
  });
});

describe("usePersistence.importDiagram", () => {
  it("flushes autosave, imports as a new id, appends (imported) on title collision, and keeps original", async () => {
    const boot = createDiagram("My AWS: prod");
    useEditor.getState().loadDiagram(boot);
    stopPersistence = startPersistence({ bootDiagram: boot, autosaveDelayMs: 5000 });
    await waitForReady();

    // Make an unsaved edit on the current diagram.
    useEditor.getState().dispatch((d, ctx) => addNode(d, ctx, { iconId: "hairline/router", tile: { x: 0, y: 0 } })!.diagram);

    // Import another diagram with the same title and an explicit id.
    const incoming = makeRichDiagram();
    const incomingOriginalId = incoming.id;

    await usePersistence.getState().importDiagram(incoming);

    const active = useEditor.getState().history.present;
    expect(active.id).not.toBe(boot.id);
    expect(active.id).not.toBe(incomingOriginalId);
    expect(active.title).toBe("My AWS: prod (imported)");
    expect(active.nodes).toHaveLength(2);
    expect(localStorage.getItem(LAST_DIAGRAM_KEY)).toBe(active.id);

    const list = usePersistence.getState().diagrams;
    expect(list).toHaveLength(2);
    expect(list.map((d) => d.title)).toContain("My AWS: prod");
    expect(list.map((d) => d.title)).toContain("My AWS: prod (imported)");

    // Original diagram must have been flushed intact before switching.
    const db = await openLocalDb();
    expect(db).not.toBeNull();
    const originalSaved = await db!.getDiagram(boot.id);
    expect(originalSaved?.nodes).toHaveLength(1);
    expect(originalSaved?.nodes[0]?.iconId).toBe("hairline/router");
    db!.close();
  });

  it("keeps the original title when no existing diagram uses it", async () => {
    const boot = createDiagram("Existing");
    useEditor.getState().loadDiagram(boot);
    stopPersistence = startPersistence({ bootDiagram: boot, autosaveDelayMs: 50 });
    await waitForReady();

    const incoming = createDiagram("Brand new");
    await usePersistence.getState().importDiagram(incoming);

    const active = useEditor.getState().history.present;
    expect(active.title).toBe("Brand new");
    expect(active.id).not.toBe(incoming.id);
    expect(usePersistence.getState().diagrams).toHaveLength(2);
  });

  it("works in memory fallback mode when IndexedDB is unavailable", async () => {
    vi.spyOn(indexedDB, "open").mockImplementation(() => {
      throw new DOMException("Storage disabled", "SecurityError");
    });

    const boot = createDiagram("Only local");
    useEditor.getState().loadDiagram(boot);
    stopPersistence = startPersistence({ bootDiagram: boot, autosaveDelayMs: 50 });
    await waitForReady();

    const incoming = createDiagram("Only local");
    await usePersistence.getState().importDiagram(incoming);

    const active = useEditor.getState().history.present;
    expect(active.id).not.toBe(boot.id);
    expect(active.id).not.toBe(incoming.id);
    expect(active.title).toBe("Only local (imported)");
    expect(usePersistence.getState().diagrams).toHaveLength(2);
  });
});
