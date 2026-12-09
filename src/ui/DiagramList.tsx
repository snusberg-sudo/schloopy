import {
  useEffect,
  useRef,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
} from "react";
import { usePersistence } from "../persistence/persistenceStore";
import { useDiagram, useEditor } from "../store/editorStore";
import "./DiagramList.css";

type OpenMenu = {
  id: string;
  title: string;
  top: number;
  left: number;
};

type DeleteTarget = {
  id: string;
  title: string;
};

function MoreIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden="true">
      <circle cx="4" cy="8" r="1.2" fill="currentColor" />
      <circle cx="8" cy="8" r="1.2" fill="currentColor" />
      <circle cx="12" cy="8" r="1.2" fill="currentColor" />
    </svg>
  );
}

function RenameInput({
  initialTitle,
  onCommit,
  onCancel,
}: {
  initialTitle: string;
  onCommit: (next: string) => void;
  onCancel: () => void;
}) {
  const [draft, setDraft] = useState(initialTitle);
  const draftRef = useRef(initialTitle);
  const doneRef = useRef(false);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const el = inputRef.current;
    if (!el) return;
    el.focus();
    el.select();
  }, []);

  const commit = () => {
    if (doneRef.current) return;
    doneRef.current = true;
    const trimmed = draftRef.current.trim();
    if (trimmed === "" || trimmed === initialTitle) {
      onCancel();
      return;
    }
    onCommit(trimmed);
  };

  const cancel = () => {
    if (doneRef.current) return;
    doneRef.current = true;
    onCancel();
  };

  const onKeyDown = (e: ReactKeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Enter") {
      e.preventDefault();
      e.stopPropagation();
      commit();
    } else if (e.key === "Escape") {
      e.preventDefault();
      e.stopPropagation();
      cancel();
    }
  };

  return (
    <input
      ref={inputRef}
      type="text"
      className="diagram-list__rename-input"
      aria-label="Rename diagram"
      value={draft}
      onChange={(e) => {
        draftRef.current = e.target.value;
        setDraft(e.target.value);
      }}
      onKeyDown={onKeyDown}
      onBlur={commit}
    />
  );
}

const MODAL_FOCUSABLE =
  'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';
const MODAL_CONTROL =
  "button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled])";

function DeleteConfirmDialog({
  target,
  onCancel,
  onConfirm,
}: {
  target: DeleteTarget;
  onCancel: () => void;
  onConfirm: () => void;
}) {
  const dialogRef = useRef<HTMLDivElement>(null);
  const cancelRef = useRef<HTMLButtonElement>(null);
  const onCancelRef = useRef(onCancel);
  onCancelRef.current = onCancel;

  useEffect(() => {
    const previousFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    cancelRef.current?.focus();

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        e.stopPropagation();
        onCancelRef.current();
        return;
      }
      if (e.key === "Tab" && dialogRef.current) {
        const focusable = [...dialogRef.current.querySelectorAll<HTMLElement>(MODAL_FOCUSABLE)];
        if (focusable.length === 0) {
          e.preventDefault();
          e.stopPropagation();
          return;
        }
        const first = focusable[0]!;
        const last = focusable[focusable.length - 1]!;
        const active = document.activeElement as HTMLElement | null;
        const inside = active !== null && dialogRef.current.contains(active) && focusable.includes(active);
        if (!inside) {
          e.preventDefault();
          e.stopPropagation();
          (e.shiftKey ? last : first).focus();
        } else if (e.shiftKey && active === first) {
          e.preventDefault();
          e.stopPropagation();
          last.focus();
        } else if (!e.shiftKey && active === last) {
          e.preventDefault();
          e.stopPropagation();
          first.focus();
        }
        return;
      }
      if (e.key === " " || e.code === "Space" || e.key === "Enter") {
        const inControl =
          e.target instanceof HTMLElement &&
          dialogRef.current !== null &&
          dialogRef.current.contains(e.target) &&
          e.target.matches(MODAL_CONTROL);
        if (!inControl) {
          e.preventDefault();
          e.stopPropagation();
        }
        return;
      }
      // Keep canvas shortcuts from firing while the confirmation modal is open.
      e.stopPropagation();
    };
    window.addEventListener("keydown", onKeyDown, true);
    return () => {
      window.removeEventListener("keydown", onKeyDown, true);
      if (previousFocus && previousFocus !== document.body && previousFocus.isConnected) {
        previousFocus.focus();
      }
    };
  }, []);

  return (
    <div
      className="diagram-dialog__backdrop"
      onPointerDown={(e) => {
        if (e.target === e.currentTarget) onCancel();
      }}
    >
      <div
        ref={dialogRef}
        className="diagram-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="delete-diagram-title"
        aria-describedby="delete-diagram-desc"
      >
        <h2 id="delete-diagram-title" className="diagram-dialog__title">
          Delete diagram?
        </h2>
        <p id="delete-diagram-desc" className="diagram-dialog__body">
          “{target.title}” will be permanently deleted from this browser.
        </p>
        <div className="diagram-dialog__actions">
          <button
            ref={cancelRef}
            type="button"
            className="diagram-dialog__btn diagram-dialog__btn--ghost"
            onClick={onCancel}
          >
            Cancel
          </button>
          <button
            type="button"
            className="diagram-dialog__btn diagram-dialog__btn--danger"
            onClick={onConfirm}
          >
            Delete diagram
          </button>
        </div>
      </div>
    </div>
  );
}

/** Floating sidebar drawer for creating, switching, renaming, duplicating and deleting diagrams. */
export function DiagramList() {
  const mode = useEditor((s) => s.mode);
  const current = useDiagram();
  const drawerOpen = usePersistence((s) => s.drawerOpen);
  const diagrams = usePersistence((s) => s.diagrams);
  const setDrawerOpen = usePersistence((s) => s.setDrawerOpen);
  const createNewDiagram = usePersistence((s) => s.createNewDiagram);
  const openDiagram = usePersistence((s) => s.openDiagram);
  const renameDiagram = usePersistence((s) => s.renameDiagram);
  const duplicateDiagram = usePersistence((s) => s.duplicateDiagram);
  const deleteDiagram = usePersistence((s) => s.deleteDiagram);

  const [openMenu, setOpenMenu] = useState<OpenMenu | null>(null);
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<DeleteTarget | null>(null);

  const drawerRef = useRef<HTMLElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const menuTriggerRef = useRef<HTMLButtonElement | null>(null);

  // Close the drawer automatically when switching to View mode.
  useEffect(() => {
    if (mode === "view" && drawerOpen) {
      setDrawerOpen(false);
    }
  }, [mode, drawerOpen, setDrawerOpen]);

  // Reset transient menu/rename/dialog states when the drawer closes.
  useEffect(() => {
    if (!drawerOpen) {
      setOpenMenu(null);
      setRenamingId(null);
      setDeleteTarget(null);
    }
  }, [drawerOpen]);

  // Focus first item and handle Escape / outside click for the row action menu.
  useEffect(() => {
    if (!openMenu) return;
    menuRef.current?.querySelector<HTMLElement>('[role="menuitem"]')?.focus();

    const onPointerDown = (e: PointerEvent) => {
      if (
        e.target instanceof Node &&
        (menuRef.current?.contains(e.target) || menuTriggerRef.current?.contains(e.target))
      ) {
        return;
      }
      setOpenMenu(null);
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        e.stopPropagation();
        setOpenMenu(null);
        menuTriggerRef.current?.focus();
      }
    };
    document.addEventListener("pointerdown", onPointerDown);
    window.addEventListener("keydown", onKeyDown, true);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      window.removeEventListener("keydown", onKeyDown, true);
    };
  }, [openMenu]);

  // Close the drawer on Escape or outside click when no nested overlay/input is active.
  useEffect(() => {
    if (!drawerOpen || openMenu || renamingId || deleteTarget) return;

    const onPointerDown = (e: PointerEvent) => {
      if (!(e.target instanceof Element)) return;
      if (drawerRef.current?.contains(e.target)) return;
      if (e.target.closest('[data-testid="diagrams-button"]')) return;
      setDrawerOpen(false);
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        e.stopPropagation();
        setDrawerOpen(false);
      }
    };
    document.addEventListener("pointerdown", onPointerDown);
    window.addEventListener("keydown", onKeyDown, true);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      window.removeEventListener("keydown", onKeyDown, true);
    };
  }, [drawerOpen, openMenu, renamingId, deleteTarget, setDrawerOpen]);

  if (!drawerOpen || mode !== "edit") return null;

  const rows =
    diagrams.length > 0
      ? diagrams
      : [{ id: current.id, title: current.title, updatedAt: 0 }];

  const openRowMenu = (id: string, title: string, button: HTMLButtonElement) => {
    if (openMenu?.id === id) {
      setOpenMenu(null);
      return;
    }
    menuTriggerRef.current = button;
    const rect = button.getBoundingClientRect();
    const menuWidth = 156;
    const menuHeight = 112;
    const left = Math.max(12, Math.min(rect.right - menuWidth, window.innerWidth - menuWidth - 12));
    const below = rect.bottom + 4;
    const top =
      below + menuHeight > window.innerHeight - 12 ? Math.max(12, rect.top - menuHeight - 4) : below;
    setOpenMenu({ id, title, top, left });
  };

  const onMenuKeyDown = (e: ReactKeyboardEvent<HTMLDivElement>) => {
    if (e.key === "ArrowLeft" || e.key === "ArrowRight") {
      e.preventDefault();
      e.stopPropagation();
      return;
    }
    const items = [...(menuRef.current?.querySelectorAll<HTMLElement>('[role="menuitem"]') ?? [])];
    if (items.length === 0) return;
    const idx = items.indexOf(document.activeElement as HTMLElement);
    if (e.key === "ArrowDown") {
      e.preventDefault();
      e.stopPropagation();
      items[(idx + 1 + items.length) % items.length]?.focus();
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      e.stopPropagation();
      items[(idx - 1 + items.length) % items.length]?.focus();
    } else if (e.key === "Home") {
      e.preventDefault();
      e.stopPropagation();
      items[0]?.focus();
    } else if (e.key === "End") {
      e.preventDefault();
      e.stopPropagation();
      items[items.length - 1]?.focus();
    }
  };

  return (
    <>
      <aside id="diagram-list" ref={drawerRef} className="diagram-list" aria-label="Diagrams">
        <div className="diagram-list__header">
          <h2 className="diagram-list__heading">Diagrams</h2>
        </div>

        <button
          type="button"
          className="diagram-list__new-btn"
          onClick={() => {
            void createNewDiagram();
          }}
        >
          New diagram
        </button>

        <ul className="diagram-list__scroll">
          {rows.map((item) => {
            const isActive = item.id === current.id;
            const displayTitle = isActive ? current.title : item.title;
            const isRenaming = renamingId === item.id;

            return (
              <li
                key={item.id}
                className="diagram-list__row"
                data-active={isActive ? "true" : undefined}
                data-diagram-id={item.id}
              >
                {isRenaming ? (
                  <RenameInput
                    initialTitle={displayTitle}
                    onCommit={(nextTitle) => {
                      setRenamingId(null);
                      void renameDiagram(item.id, nextTitle);
                    }}
                    onCancel={() => setRenamingId(null)}
                  />
                ) : (
                  <button
                    type="button"
                    className="diagram-list__item-btn"
                    title={displayTitle}
                    aria-current={isActive ? "true" : undefined}
                    onClick={() => {
                      void openDiagram(item.id);
                    }}
                  >
                    <span className="diagram-list__item-title">{displayTitle}</span>
                  </button>
                )}

                <button
                  type="button"
                  className="diagram-list__more-btn"
                  aria-label={`Actions for ${displayTitle}`}
                  aria-haspopup="menu"
                  aria-expanded={openMenu?.id === item.id}
                  onClick={(e) => openRowMenu(item.id, displayTitle, e.currentTarget)}
                >
                  <MoreIcon />
                </button>
              </li>
            );
          })}
        </ul>
      </aside>

      {openMenu ? (
        <div
          ref={menuRef}
          className="diagram-list__menu"
          role="menu"
          aria-label={`Actions for ${openMenu.title}`}
          style={{ top: openMenu.top, left: openMenu.left }}
          onKeyDown={onMenuKeyDown}
        >
          <button
            type="button"
            role="menuitem"
            className="diagram-list__menu-item"
            onClick={() => {
              const id = openMenu.id;
              setOpenMenu(null);
              setRenamingId(id);
            }}
          >
            Rename
          </button>
          <button
            type="button"
            role="menuitem"
            className="diagram-list__menu-item"
            onClick={() => {
              const id = openMenu.id;
              setOpenMenu(null);
              void duplicateDiagram(id);
            }}
          >
            Duplicate
          </button>
          <button
            type="button"
            role="menuitem"
            className="diagram-list__menu-item diagram-list__menu-item--danger"
            onClick={() => {
              const target = { id: openMenu.id, title: openMenu.title };
              setOpenMenu(null);
              menuTriggerRef.current?.focus();
              setDeleteTarget(target);
            }}
          >
            Delete diagram
          </button>
        </div>
      ) : null}

      {deleteTarget ? (
        <DeleteConfirmDialog
          target={deleteTarget}
          onCancel={() => setDeleteTarget(null)}
          onConfirm={() => {
            const id = deleteTarget.id;
            setDeleteTarget(null);
            void deleteDiagram(id);
          }}
        />
      ) : null}
    </>
  );
}
