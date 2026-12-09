import "fake-indexeddb/auto";
import { deleteDB } from "idb";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createDiagram, type UserIcon } from "../../core/model";
import {
  LAST_DIAGRAM_KEY,
  openLocalDb,
  readLastDiagramId,
  writeLastDiagramId,
  type LocalDb,
} from "../db";

const openDbs: LocalDb[] = [];

afterEach(async () => {
  for (const db of openDbs.splice(0)) db.close();
  await deleteDB("schloopy");
  localStorage.clear();
  vi.restoreAllMocks();
});

describe("LocalDb", () => {
  it("puts, gets, lists newest-first, and deletes diagrams", async () => {
    const db = await openLocalDb();
    expect(db).not.toBeNull();
    openDbs.push(db!);

    const first = createDiagram("First");
    const second = createDiagram("Second");
    const third = createDiagram("Third");

    const t1 = await db!.putDiagram(first);
    const t2 = await db!.putDiagram(second);
    const t3 = await db!.putDiagram(third);

    expect(t2).toBeGreaterThan(t1);
    expect(t3).toBeGreaterThan(t2);

    expect(await db!.getDiagram(first.id)).toEqual(first);
    expect(await db!.getDiagram("missing")).toBeNull();

    const list1 = await db!.listDiagrams();
    expect(list1.map((d) => d.id)).toEqual([third.id, second.id, first.id]);
    expect(list1.map((d) => d.title)).toEqual(["Third", "Second", "First"]);

    // Updating the oldest diagram moves it to the top.
    const updatedFirst = { ...first, title: "First updated" };
    const t4 = await db!.putDiagram(updatedFirst);
    expect(t4).toBeGreaterThan(t3);

    const list2 = await db!.listDiagrams();
    expect(list2.map((d) => d.id)).toEqual([first.id, third.id, second.id]);
    expect(list2[0]).toEqual({ id: first.id, title: "First updated", updatedAt: t4 });

    await db!.deleteDiagram(second.id);
    expect(await db!.getDiagram(second.id)).toBeNull();
    expect((await db!.listDiagrams()).map((d) => d.id)).toEqual([first.id, third.id]);
  });

  it("stores, lists, and deletes user icons in myIcons", async () => {
    const db = await openLocalDb();
    expect(db).not.toBeNull();
    openDbs.push(db!);

    const icon: UserIcon = {
      id: "user/box",
      name: "Box",
      svgDataUrl: "data:image/svg+xml,<svg/>",
      footprint: { w: 2, h: 2 },
      calibration: { scale: 1, dx: 0, dy: 0 },
    };

    expect(await db!.listMyIcons()).toEqual([]);
    await db!.putMyIcon(icon);
    expect(await db!.listMyIcons()).toEqual([icon]);

    await db!.deleteMyIcon(icon.id);
    expect(await db!.listMyIcons()).toEqual([]);
  });

  it("returns null when indexedDB.open throws", async () => {
    vi.spyOn(indexedDB, "open").mockImplementation(() => {
      throw new DOMException("Storage disabled", "SecurityError");
    });

    const db = await openLocalDb();
    expect(db).toBeNull();
  });

  it("returns null when accessing global indexedDB getter throws SecurityError", async () => {
    const original = Object.getOwnPropertyDescriptor(globalThis, "indexedDB");
    Object.defineProperty(globalThis, "indexedDB", {
      configurable: true,
      get() {
        throw new DOMException("Access denied", "SecurityError");
      },
    });
    try {
      const db = await openLocalDb();
      expect(db).toBeNull();
    } finally {
      if (original) Object.defineProperty(globalThis, "indexedDB", original);
    }
  });

  it("reads and writes schloopy:lastDiagram safely", () => {
    expect(readLastDiagramId()).toBeNull();
    writeLastDiagramId("abc-123");
    expect(localStorage.getItem(LAST_DIAGRAM_KEY)).toBe("abc-123");
    expect(readLastDiagramId()).toBe("abc-123");
    writeLastDiagramId(null);
    expect(readLastDiagramId()).toBeNull();

    vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
      throw new Error("blocked");
    });
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new Error("blocked");
    });
    expect(readLastDiagramId()).toBeNull();
    expect(() => writeLastDiagramId("x")).not.toThrow();
  });
});
