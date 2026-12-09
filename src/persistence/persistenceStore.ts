import { create } from "zustand";
import { setTitle } from "../core/commands";
import { createDiagram, newId, type Diagram, type UserIcon } from "../core/model";
import { syncMyIconsToRegistry } from "../icons/myIcons";
import { useEditor } from "../store/editorStore";
import { createAutosaver, type Autosaver } from "./autosave";
import {
  openLocalDb,
  readLastDiagramId,
  writeLastDiagramId,
  type DiagramSummary,
  type LocalDb,
} from "./db";
import { createTabSync, type TabSync } from "./tabSync";

export type ConflictInfo = {
  id: string;
  updatedAt: number;
};

export type PersistenceState = {
  db: LocalDb | null;
  ready: boolean;
  storageError: boolean;
  diagrams: DiagramSummary[];
  myIcons: UserIcon[];
  conflict: ConflictInfo | null;
  drawerOpen: boolean;

  setDrawerOpen(open: boolean): void;
  toggleDrawer(): void;
  createNewDiagram(): Promise<void>;
  openDiagram(id: string): Promise<void>;
  renameDiagram(id: string, title: string): Promise<void>;
  duplicateDiagram(id: string): Promise<void>;
  deleteDiagram(id: string): Promise<void>;
  importDiagram(diagram: Diagram): Promise<void>;
  reloadConflictedDiagram(): Promise<void>;
  flushAutosave(): Promise<void>;
  addMyIcon(icon: UserIcon): Promise<void>;
  addMyIcons(icons: UserIcon[]): Promise<void>;
  updateMyIcon(icon: UserIcon): Promise<void>;
  deleteMyIcon(id: string): Promise<void>;
};

const DEFAULT_TITLE = "Untitled diagram";

/**
 * Captured once at module load so startup hydration never clobbers a diagram that was
 * already loaded (e.g. via dev hook) or edited before IndexedDB finishes opening.
 */
const INITIAL_BOOT_DIAGRAM = useEditor.getState().history.present;

let activeAutosaver: Autosaver | null = null;
let activeTabSync: TabSync | null = null;
let internalLoading = false;
const knownUpdatedAt = new Map<string, number>();
const memoryDiagrams = new Map<string, Diagram>();

function loadIntoEditor(diagram: Diagram): void {
  internalLoading = true;
  try {
    useEditor.getState().loadDiagram(diagram);
  } finally {
    internalLoading = false;
  }
}

function upsertSummary(id: string, title: string, updatedAt: number): void {
  usePersistence.setState((s) => {
    const rest = s.diagrams.filter((item) => item.id !== id);
    const next = [{ id, title, updatedAt }, ...rest].sort((a, b) => b.updatedAt - a.updatedAt);
    return { diagrams: next };
  });
}

function updateSummaryTitle(id: string, title: string): void {
  usePersistence.setState((s) => {
    if (!s.diagrams.some((item) => item.id === id)) return s;
    return {
      diagrams: s.diagrams.map((item) => (item.id === id ? { ...item, title } : item)),
    };
  });
}

function memorySummaries(): DiagramSummary[] {
  const existing = new Map(usePersistence.getState().diagrams.map((d) => [d.id, d.updatedAt]));
  return [...memoryDiagrams.values()]
    .map((d) => ({ id: d.id, title: d.title, updatedAt: existing.get(d.id) ?? Date.now() }))
    .sort((a, b) => b.updatedAt - a.updatedAt);
}

async function persistDiagram(db: LocalDb, diagram: Diagram): Promise<number | null> {
  try {
    const updatedAt = await db.putDiagram(diagram);
    knownUpdatedAt.set(diagram.id, updatedAt);
    activeTabSync?.announce(diagram.id, updatedAt);
    upsertSummary(diagram.id, diagram.title, updatedAt);
    return updatedAt;
  } catch {
    usePersistence.setState({ storageError: true });
    return null;
  }
}

export const usePersistence = create<PersistenceState>()((set, get) => ({
  db: null,
  ready: false,
  storageError: false,
  diagrams: [],
  myIcons: [],
  conflict: null,
  drawerOpen: false,

  setDrawerOpen: (drawerOpen) => set({ drawerOpen }),
  toggleDrawer: () => set((s) => ({ drawerOpen: !s.drawerOpen })),

  async flushAutosave() {
    await activeAutosaver?.flush();
  },

  async createNewDiagram() {
    await activeAutosaver?.flush();
    const fresh = createDiagram(DEFAULT_TITLE);
    const { db } = get();
    if (db) {
      const saved = await persistDiagram(db, fresh);
      if (saved === null) {
        memoryDiagrams.set(fresh.id, fresh);
        upsertSummary(fresh.id, fresh.title, Date.now());
      }
      writeLastDiagramId(fresh.id);
    } else {
      memoryDiagrams.set(fresh.id, fresh);
      upsertSummary(fresh.id, fresh.title, Date.now());
    }
    set({ conflict: null, drawerOpen: false });
    loadIntoEditor(fresh);
  },

  async openDiagram(id) {
    const current = useEditor.getState().history.present;
    const { db, conflict } = get();
    if (current.id === id && (!conflict || conflict.id !== id)) {
      set({ drawerOpen: false });
      return;
    }

    await activeAutosaver?.flush();

    let loaded: Diagram | null = null;
    if (db) {
      try {
        loaded = await db.getDiagram(id);
      } catch {
        set({ storageError: true });
        loaded = memoryDiagrams.get(id) ?? null;
      }
      if (loaded) {
        try {
          const list = await db.listDiagrams();
          const meta = list.find((item) => item.id === id);
          if (meta) knownUpdatedAt.set(id, meta.updatedAt);
          set({ diagrams: list });
        } catch {
          set({ storageError: true });
        }
        writeLastDiagramId(id);
      }
    } else {
      loaded = memoryDiagrams.get(id) ?? null;
    }

    if (!loaded) return;
    set({ conflict: null, drawerOpen: false });
    loadIntoEditor(loaded);
  },

  async renameDiagram(id, rawTitle) {
    const trimmed = rawTitle.trim();
    if (!trimmed) return;

    const current = useEditor.getState().history.present;
    if (current.id === id) {
      if (current.title === trimmed) return;
      useEditor.getState().dispatch((d) => setTitle(d, trimmed));
      updateSummaryTitle(id, trimmed);
      const { conflict } = get();
      if (!conflict || conflict.id !== id) {
        await activeAutosaver?.flush();
      }
      return;
    }

    const { db } = get();
    if (db) {
      let target: Diagram | null;
      try {
        target = await db.getDiagram(id);
      } catch {
        set({ storageError: true });
        target = memoryDiagrams.get(id) ?? null;
      }
      if (!target) return;
      const renamed = setTitle(target, trimmed);
      const saved = await persistDiagram(db, renamed);
      if (saved === null) {
        memoryDiagrams.set(id, renamed);
        upsertSummary(id, renamed.title, Date.now());
      }
    } else {
      const target = memoryDiagrams.get(id);
      if (!target) return;
      const renamed = setTitle(target, trimmed);
      memoryDiagrams.set(id, renamed);
      upsertSummary(id, renamed.title, Date.now());
    }
  },

  async duplicateDiagram(id) {
    await activeAutosaver?.flush();

    const editor = useEditor.getState();
    const { db } = get();
    let source: Diagram | null = null;
    if (editor.history.present.id === id) {
      source = { ...editor.history.present, view: editor.view };
    } else if (db) {
      try {
        source = await db.getDiagram(id);
      } catch {
        set({ storageError: true });
        source = memoryDiagrams.get(id) ?? null;
      }
    } else {
      source = memoryDiagrams.get(id) ?? null;
    }
    if (!source) return;

    const copy: Diagram = {
      ...structuredClone(source),
      id: newId(),
      title: `${source.title} copy`,
    };

    if (db) {
      const saved = await persistDiagram(db, copy);
      if (saved === null) {
        memoryDiagrams.set(copy.id, copy);
        upsertSummary(copy.id, copy.title, Date.now());
      }
      writeLastDiagramId(copy.id);
    } else {
      memoryDiagrams.set(copy.id, copy);
      upsertSummary(copy.id, copy.title, Date.now());
    }
    set({ conflict: null });
    loadIntoEditor(copy);
  },

  async deleteDiagram(id) {
    const currentId = useEditor.getState().history.present.id;
    if (id === currentId) {
      activeAutosaver?.cancel();
    }
    await activeAutosaver?.flush();

    const { db } = get();
    let remaining: DiagramSummary[] = [];
    if (db) {
      try {
        await db.deleteDiagram(id);
        remaining = await db.listDiagrams();
      } catch {
        set({ storageError: true });
        return;
      }
    } else {
      memoryDiagrams.delete(id);
      remaining = memorySummaries();
    }
    knownUpdatedAt.delete(id);

    if (id !== currentId) {
      set({ diagrams: remaining });
      return;
    }

    set({ conflict: null, diagrams: remaining });

    for (const candidate of remaining) {
      let next: Diagram | null = null;
      if (db) {
        try {
          next = await db.getDiagram(candidate.id);
        } catch {
          set({ storageError: true });
          next = memoryDiagrams.get(candidate.id) ?? null;
        }
      } else {
        next = memoryDiagrams.get(candidate.id) ?? null;
      }
      if (next) {
        knownUpdatedAt.set(candidate.id, candidate.updatedAt);
        if (db) writeLastDiagramId(candidate.id);
        loadIntoEditor(next);
        return;
      }
    }

    const fresh = createDiagram(DEFAULT_TITLE);
    if (db) {
      const saved = await persistDiagram(db, fresh);
      if (saved === null) {
        memoryDiagrams.set(fresh.id, fresh);
        upsertSummary(fresh.id, fresh.title, Date.now());
      }
      writeLastDiagramId(fresh.id);
    } else {
      memoryDiagrams.set(fresh.id, fresh);
      upsertSummary(fresh.id, fresh.title, Date.now());
    }
    loadIntoEditor(fresh);
  },

  async importDiagram(diagram) {
    await activeAutosaver?.flush();

    const { db } = get();
    let existing: DiagramSummary[];
    if (db) {
      try {
        existing = await db.listDiagrams();
        set({ diagrams: existing });
      } catch {
        set({ storageError: true });
        existing = get().diagrams;
      }
    } else {
      existing = get().diagrams;
    }

    const existingTitles = new Set(existing.map((item) => item.title));
    const title = existingTitles.has(diagram.title)
      ? `${diagram.title} (imported)`
      : diagram.title;

    const imported: Diagram = {
      ...structuredClone(diagram),
      id: newId(),
      title,
    };

    if (db) {
      const saved = await persistDiagram(db, imported);
      if (saved === null) {
        memoryDiagrams.set(imported.id, imported);
        upsertSummary(imported.id, imported.title, Date.now());
      }
      writeLastDiagramId(imported.id);
    } else {
      memoryDiagrams.set(imported.id, imported);
      upsertSummary(imported.id, imported.title, Date.now());
    }
    set({ conflict: null });
    loadIntoEditor(imported);
  },

  async reloadConflictedDiagram() {
    const { db, conflict } = get();
    if (!conflict) return;
    const { id, updatedAt } = conflict;

    activeAutosaver?.cancel();

    if (!db) {
      set({ conflict: null });
      return;
    }

    try {
      const [latest, list] = await Promise.all([db.getDiagram(id), db.listDiagrams()]);
      const meta = list.find((item) => item.id === id);
      knownUpdatedAt.set(id, Math.max(updatedAt, meta?.updatedAt ?? 0));
      set({ conflict: null, diagrams: list });

      if (latest) {
        loadIntoEditor(latest);
      }
    } catch {
      set({ storageError: true, conflict: null });
    }
  },

  async addMyIcon(icon) {
    const next = [...get().myIcons.filter((u) => u.id !== icon.id), icon];
    set({ myIcons: next });
    syncMyIconsToRegistry(next);
    const { db } = get();
    if (db) {
      try {
        await db.putMyIcon(icon);
      } catch {
        set({ storageError: true });
      }
    }
  },

  async addMyIcons(icons) {
    if (icons.length === 0) return;
    const byId = new Map<string, UserIcon>(get().myIcons.map((u) => [u.id, u]));
    for (const icon of icons) byId.set(icon.id, icon);
    const next = [...byId.values()];
    set({ myIcons: next });
    syncMyIconsToRegistry(next);
    const { db } = get();
    if (db) {
      try {
        for (const icon of icons) {
          await db.putMyIcon(icon);
        }
      } catch {
        set({ storageError: true });
      }
    }
  },

  async updateMyIcon(icon) {
    const current = get().myIcons;
    const existing = current.find((u) => u.id === icon.id);
    if (!existing || existing.svgDataUrl !== icon.svgDataUrl) return;
    const next = current.map((u) => (u.id === icon.id ? icon : u));
    set({ myIcons: next });
    syncMyIconsToRegistry(next);
    const { db } = get();
    if (db) {
      try {
        await db.putMyIcon(icon);
      } catch {
        set({ storageError: true });
      }
    }
  },

  async deleteMyIcon(id) {
    const current = get().myIcons;
    if (!current.some((u) => u.id === id)) return;
    const next = current.filter((u) => u.id !== id);
    set({ myIcons: next });
    syncMyIconsToRegistry(next);
    const { db } = get();
    if (db) {
      try {
        await db.deleteMyIcon(id);
      } catch {
        set({ storageError: true });
      }
    }
  },
}));

export type StartPersistenceOptions = {
  /** Override the expected unmodified boot diagram (used by unit tests). */
  bootDiagram?: Diagram;
  autosaveDelayMs?: number;
};

/**
 * Starts local storage hydration, debounced autosave, and cross-tab conflict detection.
 * Returns a cleanup function suitable for a React `useEffect`.
 */
export function startPersistence(options: StartPersistenceOptions = {}): () => void {
  const expectedBootDiagram = options.bootDiagram ?? INITIAL_BOOT_DIAGRAM;
  const delayMs = options.autosaveDelayMs ?? 500;
  let cancelled = false;
  let openedDb: LocalDb | null = null;

  const tabSync = createTabSync();
  activeTabSync = tabSync;

  const autosaver = createAutosaver(
    async (diagram) => {
      if (cancelled) return;
      const state = usePersistence.getState();
      if (!state.db) return;
      if (state.conflict && state.conflict.id === diagram.id) return;
      const updatedAt = await state.db.putDiagram(diagram);
      if (cancelled) return;
      knownUpdatedAt.set(diagram.id, updatedAt);
      tabSync.announce(diagram.id, updatedAt);
      upsertSummary(diagram.id, diagram.title, updatedAt);
    },
    {
      delayMs,
      onError: () => {
        if (!cancelled) usePersistence.setState({ storageError: true });
      },
    },
  );
  activeAutosaver = autosaver;

  const unsubSync = tabSync.onRemoteSave((id, remoteUpdatedAt) => {
    if (cancelled) return;
    const current = useEditor.getState().history.present;
    const known = knownUpdatedAt.get(id) ?? 0;

    if (current.id === id && remoteUpdatedAt > known) {
      autosaver.cancel();
      usePersistence.setState({ conflict: { id, updatedAt: remoteUpdatedAt } });
    }

    const db = usePersistence.getState().db;
    if (db) {
      void db
        .listDiagrams()
        .then((list) => {
          if (!cancelled) usePersistence.setState({ diagrams: list });
        })
        .catch(() => {});
    }
  });

  const unsubEditor = useEditor.subscribe((state, prev) => {
    if (cancelled || internalLoading) return;
    if (state.history.present === prev.history.present) return;

    const next = state.history.present;
    const prevDiagram = prev.history.present;

    // External replacement (e.g. dev hook) switched to another diagram.
    if (next.id !== prevDiagram.id) {
      autosaver.cancel();
      const conflict = usePersistence.getState().conflict;
      if (conflict && conflict.id !== next.id) {
        usePersistence.setState({ conflict: null });
      }
      return;
    }

    const pState = usePersistence.getState();
    if (pState.conflict && pState.conflict.id === next.id) return;

    if (next.title !== prevDiagram.title) {
      updateSummaryTitle(next.id, next.title);
    }

    const withView: Diagram = { ...next, view: state.view };
    if (pState.db) {
      autosaver.schedule(withView);
    } else if (pState.ready) {
      memoryDiagrams.set(next.id, withView);
      upsertSummary(next.id, next.title, Date.now());
    }
  });

  void (async () => {
    const db = await openLocalDb();
    if (cancelled) {
      db?.close();
      return;
    }

    if (!db) {
      const current = useEditor.getState().history.present;
      const withView: Diagram = { ...current, view: useEditor.getState().view };
      memoryDiagrams.set(current.id, withView);
      syncMyIconsToRegistry(usePersistence.getState().myIcons);
      usePersistence.setState({
        db: null,
        ready: true,
        storageError: true,
        diagrams: [{ id: current.id, title: current.title, updatedAt: Date.now() }],
      });
      return;
    }

    openedDb = db;
    usePersistence.setState({ db, storageError: false });

    let list: DiagramSummary[];
    let storedIcons: UserIcon[];
    try {
      [list, storedIcons] = await Promise.all([db.listDiagrams(), db.listMyIcons()]);
    } catch {
      if (!cancelled) usePersistence.setState({ ready: true, storageError: true });
      return;
    }
    if (cancelled) return;

    // Merge any icons imported before hydration finished with those stored in IndexedDB.
    const mergedIconsById = new Map<string, UserIcon>(storedIcons.map((u) => [u.id, u]));
    for (const memIcon of usePersistence.getState().myIcons) {
      if (!mergedIconsById.has(memIcon.id)) {
        mergedIconsById.set(memIcon.id, memIcon);
        void db.putMyIcon(memIcon).catch(() => {});
      }
    }
    const hydratedIcons = [...mergedIconsById.values()];
    usePersistence.setState({ myIcons: hydratedIcons });
    syncMyIconsToRegistry(hydratedIcons);

    // Startup race guard: if the diagram was already replaced or edited before hydration
    // completed, never clobber the active editor state.
    const current = useEditor.getState().history.present;
    if (current !== expectedBootDiagram) {
      usePersistence.setState({ diagrams: list, ready: true });
      if (current.id === expectedBootDiagram.id) {
        await persistDiagram(db, { ...current, view: useEditor.getState().view });
        if (!cancelled) writeLastDiagramId(current.id);
      }
      return;
    }

    let target: Diagram | null = null;
    let targetUpdatedAt = 0;

    const lastId = readLastDiagramId();
    if (lastId) {
      const candidate = await db.getDiagram(lastId).catch(() => null);
      if (cancelled) return;
      if (candidate) {
        target = candidate;
        targetUpdatedAt = list.find((item) => item.id === lastId)?.updatedAt ?? Date.now();
      }
    }

    if (!target) {
      for (const summary of list) {
        const candidate = await db.getDiagram(summary.id).catch(() => null);
        if (cancelled) return;
        if (candidate) {
          target = candidate;
          targetUpdatedAt = summary.updatedAt;
          break;
        }
      }
    }

    // Re-check after async IndexedDB lookups.
    const latestCurrent = useEditor.getState().history.present;
    if (cancelled || latestCurrent !== expectedBootDiagram) {
      if (!cancelled) {
        usePersistence.setState({ diagrams: list, ready: true });
        if (latestCurrent.id === expectedBootDiagram.id) {
          writeLastDiagramId(latestCurrent.id);
        }
      }
      return;
    }

    if (target) {
      knownUpdatedAt.set(target.id, targetUpdatedAt);
      writeLastDiagramId(target.id);
      usePersistence.setState({ diagrams: list, ready: true });
      loadIntoEditor(target);
      return;
    }

    // Fresh browser with no saved diagrams: persist the initial Untitled diagram.
    const initialWithView: Diagram = { ...expectedBootDiagram, view: useEditor.getState().view };
    await persistDiagram(db, initialWithView);
    if (cancelled) return;
    writeLastDiagramId(initialWithView.id);
    usePersistence.setState({ ready: true });
  })();

  return () => {
    cancelled = true;
    unsubEditor();
    unsubSync();
    autosaver.dispose();
    if (activeAutosaver === autosaver) activeAutosaver = null;
    tabSync.close();
    if (activeTabSync === tabSync) activeTabSync = null;
    openedDb?.close();
    openedDb = null;
    usePersistence.setState({ db: null, ready: false });
  };
}

/** Resets module-level persistence state (for unit tests). */
export function resetPersistenceForTests(): void {
  activeAutosaver?.dispose();
  activeAutosaver = null;
  activeTabSync?.close();
  activeTabSync = null;
  knownUpdatedAt.clear();
  memoryDiagrams.clear();
  usePersistence.setState({
    db: null,
    ready: false,
    storageError: false,
    diagrams: [],
    myIcons: [],
    conflict: null,
    drawerOpen: false,
  });
  syncMyIconsToRegistry([]);
}
