import { useEffect, useRef, useState } from "react";
import { create } from "zustand";
import { nativeRaf } from "../canvas/figureClock";
import { useExportRest } from "../canvas/nodeRuntime";
import { composeDiagramSvg, type ExportBackground } from "../export/composeSvg";
import { svgToPngBlob } from "../export/png";
import { titleSlug, triggerBlobDownload } from "../persistence/files";
import { useEditor } from "../store/editorStore";
import { useToast } from "./toastStore";
import "./ExportDialog.css";

type ExportFormat = "svg" | "png";
type ExportScope = "all" | "selection";
type ExportScale = 1 | 2 | 4;

export const useExportDialog = create<{
  open: boolean;
  openDialog(): void;
  closeDialog(): void;
}>()((set) => ({
  open: false,
  openDialog: () => set({ open: true }),
  closeDialog: () => set({ open: false }),
}));

function nextFrame(): Promise<void> {
  return new Promise((resolve) => {
    nativeRaf(() => resolve());
  });
}

function SegmentedOptionGroup<T extends string | number>({
  label,
  value,
  options,
  disabled,
  firstButtonRef,
  onChange,
}: {
  label: string;
  value: T;
  options: { value: T; label: string; disabled?: boolean }[];
  disabled?: boolean;
  firstButtonRef?: React.RefObject<HTMLButtonElement | null>;
  onChange: (next: T) => void;
}) {
  return (
    <div className="export-dialog__field">
      <span className="export-dialog__label">{label}</span>
      <div className="export-dialog__segmented" role="group" aria-label={label}>
        {options.map((opt, idx) => (
          <button
            key={String(opt.value)}
            ref={idx === 0 ? firstButtonRef : undefined}
            type="button"
            className="export-dialog__seg-btn"
            aria-pressed={value === opt.value}
            disabled={disabled || opt.disabled}
            onClick={() => onChange(opt.value)}
          >
            {opt.label}
          </button>
        ))}
      </div>
    </div>
  );
}

const MODAL_FOCUSABLE =
  'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';
const MODAL_CONTROL =
  "button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled])";

/** Modal dialog for exporting the diagram (or selection) as static SVG or PNG. */
export function ExportDialog() {
  const open = useExportDialog((s) => s.open);
  const closeDialog = useExportDialog((s) => s.closeDialog);
  const mode = useEditor((s) => s.mode);
  const selection = useEditor((s) => s.selection);

  const [format, setFormat] = useState<ExportFormat>("png");
  const [scope, setScope] = useState<ExportScope>("all");
  const [scale, setScale] = useState<ExportScale>(2);
  const [background, setBackground] = useState<ExportBackground>("ground");
  const [exporting, setExporting] = useState(false);

  const dialogRef = useRef<HTMLDivElement>(null);
  const firstBtnRef = useRef<HTMLButtonElement>(null);
  const exportingRef = useRef(false);
  exportingRef.current = exporting;

  const hasSelection = selection.length > 0;
  const activeScope: ExportScope = hasSelection ? scope : "all";

  useEffect(() => {
    if (mode !== "edit" && open) {
      closeDialog();
    }
  }, [mode, open, closeDialog]);

  useEffect(() => {
    if (!hasSelection && scope === "selection") {
      setScope("all");
    }
  }, [hasSelection, scope]);

  useEffect(() => {
    if (!open || mode !== "edit") return;
    const previousFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    firstBtnRef.current?.focus();

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        e.stopPropagation();
        if (!exportingRef.current) {
          closeDialog();
        }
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
      e.stopPropagation();
    };

    window.addEventListener("keydown", onKeyDown, true);
    return () => {
      window.removeEventListener("keydown", onKeyDown, true);
      if (previousFocus && previousFocus !== document.body && previousFocus.isConnected) {
        previousFocus.focus();
      }
    };
  }, [open, mode, closeDialog]);

  if (!open || mode !== "edit") return null;

  const handleExport = () => {
    if (exportingRef.current) return;
    const world = document.querySelector<HTMLElement>('[data-testid="world"]');
    if (!world) {
      useToast.getState().push({ tone: "error", message: "Canvas is not ready to export" });
      return;
    }

    setExporting(true);
    exportingRef.current = true;

    void (async () => {
      useExportRest.getState().setExportRest(true);
      try {
        await nextFrame();
        await nextFrame();

        const state = useEditor.getState();
        const diagram = state.history.present;
        const selectionIds =
          activeScope === "selection" && state.selection.length > 0 ? state.selection : undefined;

        const svg = composeDiagramSvg(world, diagram, {
          selectionIds,
          background,
        });

        const filename = `${titleSlug(diagram.title)}.${format}`;
        if (format === "svg") {
          const xml = new XMLSerializer().serializeToString(svg);
          const blob = new Blob([xml], { type: "image/svg+xml;charset=utf-8" });
          triggerBlobDownload(blob, filename);
        } else {
          const blob = await svgToPngBlob(svg, scale);
          triggerBlobDownload(blob, filename);
        }

        useToast.getState().push({ tone: "info", message: `Exported ${filename}` });
        closeDialog();
      } catch (error: unknown) {
        const message = error instanceof Error ? error.message : "Failed to export image";
        useToast.getState().push({ tone: "error", message });
      } finally {
        useExportRest.getState().setExportRest(false);
        setExporting(false);
        exportingRef.current = false;
      }
    })();
  };

  return (
    <div
      className="export-dialog__backdrop"
      onPointerDown={(e) => {
        if (e.target === e.currentTarget && !exporting) {
          closeDialog();
        }
      }}
    >
      <div
        ref={dialogRef}
        className="export-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="export-dialog-title"
      >
        <h2 id="export-dialog-title" className="export-dialog__title">
          Export image
        </h2>

        <div className="export-dialog__fields">
          <SegmentedOptionGroup
            label="Format"
            value={format}
            firstButtonRef={firstBtnRef}
            disabled={exporting}
            options={[
              { value: "svg", label: "SVG" },
              { value: "png", label: "PNG" },
            ]}
            onChange={setFormat}
          />

          <SegmentedOptionGroup
            label="Scope"
            value={activeScope}
            disabled={exporting}
            options={[
              { value: "all", label: "All" },
              { value: "selection", label: "Selection", disabled: !hasSelection },
            ]}
            onChange={setScope}
          />

          <SegmentedOptionGroup
            label="Scale"
            value={scale}
            disabled={exporting || format === "svg"}
            options={[
              { value: 1, label: "1×" },
              { value: 2, label: "2×" },
              { value: 4, label: "4×" },
            ]}
            onChange={setScale}
          />

          <SegmentedOptionGroup
            label="Background"
            value={background}
            disabled={exporting}
            options={[
              { value: "transparent", label: "Transparent" },
              { value: "ground", label: "Ground" },
            ]}
            onChange={setBackground}
          />
        </div>

        <div className="export-dialog__actions">
          <button
            type="button"
            className="export-dialog__btn export-dialog__btn--ghost"
            disabled={exporting}
            onClick={closeDialog}
          >
            Cancel
          </button>
          <button
            type="button"
            className="export-dialog__btn"
            disabled={exporting}
            onClick={handleExport}
          >
            Export
          </button>
        </div>
      </div>
    </div>
  );
}
