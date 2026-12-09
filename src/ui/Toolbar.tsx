import {
  useEffect,
  useRef,
  useState,
  type ChangeEvent,
  type KeyboardEvent as ReactKeyboardEvent,
  type ReactNode,
  type RefObject,
} from "react";
import { setSettings, setTitle } from "../core/commands";
import { canRedo, canUndo } from "../core/history";
import type { Diagram } from "../core/model";
import { mergeFileIcons } from "../icons/myIcons";
import { diagramToBlob, fileName, readDiagramFile, triggerBlobDownload } from "../persistence/files";
import { usePersistence } from "../persistence/persistenceStore";
import { useEditor, type Tool } from "../store/editorStore";
import { useExportDialog } from "./ExportDialog";
import { importSvgFromFile } from "./importSvgAction";
import { useToast } from "./toastStore";
import "./Toolbar.css";

type ThemeChoice = Diagram["settings"]["theme"];

const THEME_OPTIONS: { value: ThemeChoice; label: string }[] = [
  { value: "auto", label: "Auto" },
  { value: "light", label: "Light" },
  { value: "dark", label: "Dark" },
];

function Icon({ children }: { children: ReactNode }) {
  return (
    <svg className="toolbar__icon" width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden="true">
      {children}
    </svg>
  );
}

const ICONS = {
  diagrams: (
    <Icon>
      <path d="M2.5 4.5h11M2.5 8h11M2.5 11.5h11" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
    </Icon>
  ),
  select: (
    <Icon>
      <path
        d="M3.5 2.5v10.5l3-3 2 3.5 1.5-.8-2-3.5 4-.2L3.5 2.5Z"
        stroke="currentColor"
        strokeWidth="1.4"
        strokeLinejoin="round"
      />
    </Icon>
  ),
  connect: (
    <Icon>
      <circle cx="3.5" cy="12.5" r="1.5" stroke="currentColor" strokeWidth="1.4" />
      <path d="M4.7 11.3 12 4m0 0H8.5M12 4v3.5" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" />
    </Icon>
  ),
  zone: (
    <Icon>
      <rect
        x="2.5"
        y="3.5"
        width="11"
        height="9"
        rx="1.5"
        stroke="currentColor"
        strokeWidth="1.4"
        strokeDasharray="3 2"
      />
    </Icon>
  ),
  text: (
    <Icon>
      <path d="M3.5 4h9M8 4v8.5M6 12.5h4" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
    </Icon>
  ),
  undo: (
    <Icon>
      <path d="M5.5 5 2.5 8l3 3M3 8h6.5a3.5 3.5 0 0 1 0 7H8" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" />
    </Icon>
  ),
  redo: (
    <Icon>
      <path d="M10.5 5 13.5 8l-3 3M13 8H6.5a3.5 3.5 0 0 0 0 7H8" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" />
    </Icon>
  ),
  theme: (
    <Icon>
      <circle cx="8" cy="8" r="5.5" stroke="currentColor" strokeWidth="1.4" />
      <path d="M8 2.5a5.5 5.5 0 0 1 0 11V2.5Z" fill="currentColor" />
    </Icon>
  ),
  chevron: (
    <Icon>
      <path d="M4.5 6.5 8 10l3.5-3.5" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" />
    </Icon>
  ),
  check: (
    <Icon>
      <path d="M3.5 8.5 6.5 11.5 12.5 4.5" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
    </Icon>
  ),
};

const TOOLS: { id: Tool; label: string; shortcut: string; icon: ReactNode }[] = [
  { id: "select", label: "Select", shortcut: "V", icon: ICONS.select },
  { id: "connect", label: "Connect", shortcut: "C", icon: ICONS.connect },
  { id: "zone", label: "Zone", shortcut: "Z", icon: ICONS.zone },
  { id: "text", label: "Text", shortcut: "T", icon: ICONS.text },
];

function TitleField({ title, readOnly }: { title: string; readOnly: boolean }) {
  const [draft, setDraft] = useState(title);
  const draftRef = useRef(title);
  const skipBlurRef = useRef(false);

  useEffect(() => {
    draftRef.current = title;
    setDraft(title);
  }, [title]);

  if (readOnly) {
    return (
      <span className="toolbar__title-text" data-testid="toolbar-title" title={title}>
        {title}
      </span>
    );
  }

  const commit = () => {
    const trimmed = draftRef.current.trim();
    if (trimmed === "") {
      draftRef.current = title;
      setDraft(title);
      return;
    }
    if (trimmed !== title) {
      useEditor.getState().dispatch((d) => setTitle(d, trimmed));
    }
  };

  const onKeyDown = (e: ReactKeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Enter") {
      e.preventDefault();
      skipBlurRef.current = true;
      commit();
      e.currentTarget.blur();
    } else if (e.key === "Escape") {
      e.preventDefault();
      skipBlurRef.current = true;
      draftRef.current = title;
      setDraft(title);
      e.currentTarget.blur();
    }
  };

  const onBlur = () => {
    if (skipBlurRef.current) {
      skipBlurRef.current = false;
      return;
    }
    commit();
  };

  return (
    <input
      type="text"
      className="toolbar__title-input"
      aria-label="Diagram title"
      value={draft}
      onChange={(e) => {
        draftRef.current = e.target.value;
        setDraft(e.target.value);
      }}
      onKeyDown={onKeyDown}
      onBlur={onBlur}
    />
  );
}

function DropdownMenu({
  label,
  trigger,
  triggerClassName,
  triggerRef: externalTriggerRef,
  open,
  onOpenChange,
  children,
}: {
  label: string;
  trigger: ReactNode;
  triggerClassName?: string;
  triggerRef?: RefObject<HTMLButtonElement | null>;
  open: boolean;
  onOpenChange: (next: boolean) => void;
  children: ReactNode;
}) {
  const wrapRef = useRef<HTMLDivElement>(null);
  const internalTriggerRef = useRef<HTMLButtonElement>(null);
  const triggerRef = externalTriggerRef ?? internalTriggerRef;
  const menuRef = useRef<HTMLDivElement>(null);
  const onOpenChangeRef = useRef(onOpenChange);
  onOpenChangeRef.current = onOpenChange;

  useEffect(() => {
    if (!open) return;
    const items = menuRef.current?.querySelectorAll<HTMLElement>(
      '[role="menuitem"]:not([disabled]), [role="menuitemradio"]:not([disabled])',
    );
    const preferred =
      menuRef.current?.querySelector<HTMLElement>('[aria-checked="true"]:not([disabled])') ?? items?.[0];
    preferred?.focus();

    const onPointerDown = (e: PointerEvent) => {
      if (e.target instanceof Node && wrapRef.current?.contains(e.target)) return;
      onOpenChangeRef.current(false);
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        e.stopPropagation();
        onOpenChangeRef.current(false);
        triggerRef.current?.focus();
      }
    };
    document.addEventListener("pointerdown", onPointerDown);
    window.addEventListener("keydown", onKeyDown, true);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      window.removeEventListener("keydown", onKeyDown, true);
    };
  }, [open]);

  const onMenuKeyDown = (e: ReactKeyboardEvent<HTMLDivElement>) => {
    if (e.key === "ArrowLeft" || e.key === "ArrowRight") {
      e.preventDefault();
      e.stopPropagation();
      return;
    }
    const items = [
      ...(menuRef.current?.querySelectorAll<HTMLElement>(
        '[role="menuitem"]:not([disabled]), [role="menuitemradio"]:not([disabled])',
      ) ?? []),
    ];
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
    <div ref={wrapRef} className="toolbar__menu-wrap">
      <button
        ref={triggerRef}
        type="button"
        className={triggerClassName ?? "toolbar__btn"}
        aria-label={label}
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => onOpenChange(!open)}
      >
        {trigger}
      </button>
      {open ? (
        <div ref={menuRef} className="toolbar__menu" role="menu" aria-label={label} onKeyDown={onMenuKeyDown}>
          {children}
        </div>
      ) : null}
    </div>
  );
}

/** Floating top toolbar: full editing controls in Edit mode, compact chrome in View mode. */
export function Toolbar() {
  const history = useEditor((s) => s.history);
  const mode = useEditor((s) => s.mode);
  const tool = useEditor((s) => s.tool);
  const setMode = useEditor((s) => s.setMode);
  const setTool = useEditor((s) => s.setTool);
  const undo = useEditor((s) => s.undo);
  const redo = useEditor((s) => s.redo);
  const dispatch = useEditor((s) => s.dispatch);
  const drawerOpen = usePersistence((s) => s.drawerOpen);
  const toggleDrawer = usePersistence((s) => s.toggleDrawer);
  const setDrawerOpen = usePersistence((s) => s.setDrawerOpen);

  const [openMenu, setOpenMenu] = useState<"theme" | "file" | null>(null);
  const [svgInputKey, setSvgInputKey] = useState(0);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const svgInputRef = useRef<HTMLInputElement>(null);
  const themeTriggerRef = useRef<HTMLButtonElement>(null);
  const fileTriggerRef = useRef<HTMLButtonElement>(null);
  const diagram = history.present;
  const editing = mode === "edit";

  useEffect(() => {
    if (!editing && openMenu === "file") setOpenMenu(null);
    if (!editing && drawerOpen) setDrawerOpen(false);
  }, [editing, openMenu, drawerOpen, setDrawerOpen]);

  const handleSaveToFile = () => {
    setOpenMenu(null);
    const state = useEditor.getState();
    const snapshot: Diagram = { ...state.history.present, view: state.view };
    const name = fileName(snapshot.title);
    triggerBlobDownload(diagramToBlob(snapshot), name);
    useToast.getState().push({ tone: "info", message: `Saved to ${name}` });
  };

  const handleOpenFileClick = () => {
    setOpenMenu(null);
    fileInputRef.current?.click();
  };

  const handleImportSvgClick = () => {
    setOpenMenu(null);
    svgInputRef.current?.click();
  };

  const handleSvgFileChange = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.currentTarget.files?.[0];
    setSvgInputKey((n) => n + 1);
    if (!file) return;
    void importSvgFromFile(file);
  };

  const handleFileChange = (e: ChangeEvent<HTMLInputElement>) => {
    const input = e.currentTarget;
    const file = input.files?.[0];
    input.value = "";
    if (!file) return;

    void (async () => {
      try {
        const result = await readDiagramFile(file);
        if (!result.ok) {
          useToast.getState().push({ tone: "error", message: result.error });
          return;
        }
        await usePersistence.getState().importDiagram(result.diagram);
        if (result.warnings.length === 1) {
          useToast.getState().push({ tone: "warning", message: result.warnings[0]! });
        } else if (result.warnings.length > 1) {
          useToast.getState().push({
            tone: "warning",
            message: `Opened with ${result.warnings.length} warnings`,
            details: result.warnings,
          });
        }
        if (result.diagram.userIcons.length > 0) {
          const fileIcons = result.diagram.userIcons;
          const { add } = mergeFileIcons(usePersistence.getState().myIcons, fileIcons);
          if (add.length > 0) {
            const countLabel = add.length === 1 ? "1 custom icon" : `${add.length} custom icons`;
            useToast.getState().push({
              tone: "info",
              message: `This diagram includes ${countLabel}.`,
              durationMs: 0,
              action: {
                label: "Add to My icons",
                onClick: () => {
                  const { add: fresh } = mergeFileIcons(usePersistence.getState().myIcons, fileIcons);
                  void usePersistence.getState().addMyIcons(fresh);
                },
              },
            });
          }
        }
      } catch (error: unknown) {
        const message = error instanceof Error ? error.message : "Could not open diagram file.";
        useToast.getState().push({ tone: "error", message });
      }
    })();
  };

  return (
    <header className="toolbar" role="toolbar" aria-label="Diagram toolbar" data-mode={mode}>
      <div className="toolbar__group">
        {editing ? (
          <button
            type="button"
            className="toolbar__btn toolbar__icon-btn"
            aria-label="Diagrams"
            aria-controls="diagram-list"
            aria-expanded={drawerOpen}
            aria-pressed={drawerOpen}
            title="Diagrams"
            data-testid="diagrams-button"
            onClick={() => {
              setOpenMenu(null);
              toggleDrawer();
            }}
          >
            {ICONS.diagrams}
          </button>
        ) : null}
        <TitleField title={diagram.title} readOnly={!editing} />
      </div>

      {editing ? (
        <div className="toolbar__group">
          <div className="toolbar__cluster" role="group" aria-label="Tools">
            {TOOLS.map((t) => (
              <button
                key={t.id}
                type="button"
                className="toolbar__btn toolbar__icon-btn"
                aria-label={t.label}
                aria-pressed={tool === t.id}
                title={`${t.label} (${t.shortcut})`}
                data-tool-btn={t.id}
                onClick={() => setTool(t.id)}
              >
                {t.icon}
              </button>
            ))}
          </div>

          <span className="toolbar__divider" aria-hidden="true" />

          <div className="toolbar__cluster" role="group" aria-label="History">
            <button
              type="button"
              className="toolbar__btn toolbar__icon-btn"
              aria-label="Undo"
              title="Undo"
              disabled={!canUndo(history)}
              onClick={undo}
            >
              {ICONS.undo}
            </button>
            <button
              type="button"
              className="toolbar__btn toolbar__icon-btn"
              aria-label="Redo"
              title="Redo"
              disabled={!canRedo(history)}
              onClick={redo}
            >
              {ICONS.redo}
            </button>
          </div>
        </div>
      ) : null}

      <div className="toolbar__group">
        {editing ? (
          <button
            type="button"
            className="toolbar__btn toolbar__text-btn"
            aria-pressed={diagram.settings.stillAll}
            onClick={() => dispatch((d) => setSettings(d, { stillAll: !d.settings.stillAll }))}
          >
            Still all
          </button>
        ) : null}

        <div className="toolbar__segmented" role="group" aria-label="Mode">
          <button
            type="button"
            className="toolbar__seg-btn"
            aria-pressed={mode === "edit"}
            onClick={() => setMode("edit")}
          >
            Edit
          </button>
          <button
            type="button"
            className="toolbar__seg-btn"
            aria-pressed={mode === "view"}
            onClick={() => setMode("view")}
          >
            View
          </button>
        </div>

        <DropdownMenu
          label="Theme"
          trigger={ICONS.theme}
          triggerClassName="toolbar__btn toolbar__icon-btn"
          triggerRef={themeTriggerRef}
          open={openMenu === "theme"}
          onOpenChange={(next) => setOpenMenu(next ? "theme" : null)}
        >
          {THEME_OPTIONS.map((opt) => {
            const checked = diagram.settings.theme === opt.value;
            return (
              <button
                key={opt.value}
                type="button"
                role="menuitemradio"
                className="toolbar__menu-item"
                aria-checked={checked}
                onClick={() => {
                  dispatch((d) => setSettings(d, { theme: opt.value }));
                  setOpenMenu(null);
                  themeTriggerRef.current?.focus();
                }}
              >
                <span className="toolbar__menu-check">{checked ? ICONS.check : null}</span>
                <span>{opt.label}</span>
              </button>
            );
          })}
        </DropdownMenu>

        {editing ? (
          <DropdownMenu
            label="File"
            trigger={
              <>
                <span>File</span>
                {ICONS.chevron}
              </>
            }
            triggerClassName="toolbar__btn toolbar__text-btn"
            triggerRef={fileTriggerRef}
            open={openMenu === "file"}
            onOpenChange={(next) => setOpenMenu(next ? "file" : null)}
          >
            <button
              type="button"
              role="menuitem"
              className="toolbar__menu-item"
              onClick={handleSaveToFile}
            >
              <span>Save to file</span>
            </button>
            <button
              type="button"
              role="menuitem"
              className="toolbar__menu-item"
              onClick={handleOpenFileClick}
            >
              <span>Open file…</span>
            </button>
            <button
              type="button"
              role="menuitem"
              className="toolbar__menu-item"
              onClick={handleImportSvgClick}
            >
              <span>Import SVG</span>
            </button>
            <button
              type="button"
              role="menuitem"
              className="toolbar__menu-item"
              onClick={() => {
                setOpenMenu(null);
                fileTriggerRef.current?.focus();
                useExportDialog.getState().openDialog();
              }}
            >
              <span>Export image</span>
            </button>
          </DropdownMenu>
        ) : null}
      </div>
      <input
        ref={fileInputRef}
        type="file"
        accept=".json,.schloopy.json,application/json"
        className="toolbar__file-input"
        tabIndex={-1}
        aria-hidden="true"
        onChange={handleFileChange}
      />
      <input
        key={svgInputKey}
        ref={svgInputRef}
        type="file"
        accept=".svg,image/svg+xml"
        className="toolbar__file-input"
        tabIndex={-1}
        aria-hidden="true"
        onChange={handleSvgFileChange}
      />
    </header>
  );
}
