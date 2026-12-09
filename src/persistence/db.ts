import { openDB, type DBSchema, type IDBPDatabase } from "idb";
import type { Diagram, UserIcon } from "../core/model";
import { loadDiagram } from "../core/schema";

export const DB_NAME = "schloopy";
export const DB_VERSION = 1;
export const LAST_DIAGRAM_KEY = "schloopy:lastDiagram";

export type DiagramSummary = {
  id: string;
  title: string;
  updatedAt: number;
};

type DiagramRecord = {
  id: string;
  title: string;
  updatedAt: number;
  diagram: Diagram;
};

interface SchloopyDB extends DBSchema {
  diagrams: {
    key: string;
    value: DiagramRecord;
  };
  myIcons: {
    key: string;
    value: UserIcon;
  };
}

export type LocalDb = {
  listDiagrams(): Promise<DiagramSummary[]>;
  getDiagram(id: string): Promise<Diagram | null>;
  putDiagram(d: Diagram): Promise<number>;
  deleteDiagram(id: string): Promise<void>;
  listMyIcons(): Promise<UserIcon[]>;
  putMyIcon(icon: UserIcon): Promise<void>;
  deleteMyIcon(id: string): Promise<void>;
  close(): void;
};

/** Opens the local IndexedDB database, or returns null when storage is unavailable. */
export async function openLocalDb(): Promise<LocalDb | null> {
  let db: IDBPDatabase<SchloopyDB>;
  try {
    if (typeof indexedDB === "undefined" || !indexedDB) return null;
    db = await openDB<SchloopyDB>(DB_NAME, DB_VERSION, {
      upgrade(database) {
        if (!database.objectStoreNames.contains("diagrams")) {
          database.createObjectStore("diagrams", { keyPath: "id" });
        }
        if (!database.objectStoreNames.contains("myIcons")) {
          database.createObjectStore("myIcons", { keyPath: "id" });
        }
      },
    });
  } catch {
    return null;
  }

  let lastTimestamp = 0;

  return {
    async listDiagrams() {
      const all = await db.getAll("diagrams");
      return all
        .map(({ id, title, updatedAt }) => ({ id, title, updatedAt }))
        .sort((a, b) => b.updatedAt - a.updatedAt);
    },

    async getDiagram(id) {
      const record = await db.get("diagrams", id);
      if (!record) return null;
      const loaded = loadDiagram(record.diagram);
      return loaded.ok ? loaded.diagram : null;
    },

    async putDiagram(d) {
      const tx = db.transaction("diagrams", "readwrite");
      const existing = await tx.store.get(d.id);
      const updatedAt = Math.max(Date.now(), (existing?.updatedAt ?? 0) + 1, lastTimestamp + 1);
      lastTimestamp = updatedAt;
      await tx.store.put({ id: d.id, title: d.title, updatedAt, diagram: d });
      await tx.done;
      return updatedAt;
    },

    async deleteDiagram(id) {
      await db.delete("diagrams", id);
    },

    async listMyIcons() {
      return db.getAll("myIcons");
    },

    async putMyIcon(icon) {
      await db.put("myIcons", icon);
    },

    async deleteMyIcon(id) {
      await db.delete("myIcons", id);
    },

    close() {
      db.close();
    },
  };
}

export function readLastDiagramId(): string | null {
  try {
    return localStorage.getItem(LAST_DIAGRAM_KEY);
  } catch {
    return null;
  }
}

export function writeLastDiagramId(id: string | null): void {
  try {
    if (id === null) localStorage.removeItem(LAST_DIAGRAM_KEY);
    else localStorage.setItem(LAST_DIAGRAM_KEY, id);
  } catch {
    // Storage unavailable: keep running in memory.
  }
}
