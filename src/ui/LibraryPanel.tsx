import { useEffect, useMemo, useReducer, useRef, useState, type ChangeEvent, type DragEvent } from "react";
import { ICON_DRAG_TYPE, useIconDrag } from "../canvas/iconDrag";
import { placeIconNearCentre } from "../canvas/placeIcon";
import { searchIcons, subscribeIcons } from "../icons/registry";
import type { IconDefinition } from "../icons/types";
import { useEditor } from "../store/editorStore";
import { IconThumb } from "./IconThumb";
import { importSvgFromFile } from "./importSvgAction";
import { useResolvedTheme } from "./useResolvedTheme";
import "./LibraryPanel.css";

const SECTIONS: { pack: IconDefinition["pack"]; title: string }[] = [
  { pack: "hairline", title: "Hairline" },
  { pack: "schloopy", title: "Schloopy" },
  { pack: "user", title: "My icons" },
];

/** The native drag image is hidden: the canvas shows the footprint ghost instead. Preloaded so Safari honours it. */
const NO_DRAG_IMAGE = new Image(1, 1);
NO_DRAG_IMAGE.src = "data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7";

function LibraryItem({ icon, theme }: { icon: IconDefinition; theme: "light" | "dark" }) {
  const onDragStart = (e: DragEvent<HTMLButtonElement>) => {
    e.dataTransfer.setData(ICON_DRAG_TYPE, icon.id);
    // Firefox needs a standard type to start the drag.
    e.dataTransfer.setData("text/plain", icon.name);
    e.dataTransfer.effectAllowed = "copy";
    e.dataTransfer.setDragImage(NO_DRAG_IMAGE, 0, 0);
    useIconDrag.getState().start(icon.id);
  };
  return (
    <button
      type="button"
      className="library-item"
      data-icon-id={icon.id}
      draggable
      onDragStart={onDragStart}
      onDragEnd={() => useIconDrag.getState().end()}
      onDoubleClick={() => placeIconNearCentre(icon.id)}
      // A click with no pointer behind it is Enter or Space on the focused item.
      onClick={(e) => {
        if (e.detail === 0) placeIconNearCentre(icon.id);
      }}
    >
      <IconThumb icon={icon} theme={theme} />
      <span className="library-item__name">{icon.name}</span>
    </button>
  );
}

/** The left panel: search plus the icon packs. Drag an item onto the canvas, or double-click it. */
export function LibraryPanel() {
  const [query, setQuery] = useState("");
  const [iconsVersion, iconsChanged] = useReducer((n: number) => n + 1, 0);
  const [svgInputKey, bumpSvgInputKey] = useReducer((n: number) => n + 1, 0);
  const svgInputRef = useRef<HTMLInputElement>(null);
  useEffect(() => subscribeIcons(iconsChanged), []);
  const theme = useResolvedTheme();
  const hidden = useEditor((s) => s.mode === "view");

  // iconsVersion is a dependency because the results come from the registry.
  const results = useMemo(() => searchIcons(query), [query, iconsVersion]);
  const trimmed = query.trim();
  const sections = SECTIONS.map((s) => ({ ...s, icons: results.filter((i) => i.pack === s.pack) })).filter(
    (s) => s.icons.length > 0 || (s.pack === "user" && trimmed === ""),
  );

  const handleSvgChange = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.currentTarget.files?.[0];
    bumpSvgInputKey();
    if (!file) return;
    void importSvgFromFile(file);
  };

  return (
    <aside
      className="library-panel"
      aria-label="Icon library"
      data-hidden={hidden ? "true" : undefined}
      aria-hidden={hidden || undefined}
      inert={hidden || undefined}
    >
      <input
        className="library-panel__search"
        type="text"
        placeholder="Search icons"
        aria-label="Search icons"
        autoComplete="off"
        spellCheck={false}
        value={query}
        onChange={(e) => setQuery(e.target.value)}
      />
      <div className="library-panel__scroll">
        {sections.map(({ pack, title, icons }) => (
          <section key={pack} className="library-section" aria-labelledby={`library-${pack}`}>
            <h2 id={`library-${pack}`} className="library-section__title">
              {title}
            </h2>
            {icons.length > 0 ? (
              <ul className="library-section__grid">
                {icons.map((icon) => (
                  <li key={icon.id}>
                    <LibraryItem icon={icon} theme={theme} />
                  </li>
                ))}
              </ul>
            ) : null}
            {pack === "user" ? (
              <button
                type="button"
                className="library-section__import"
                onClick={() => svgInputRef.current?.click()}
              >
                Import SVG
              </button>
            ) : null}
          </section>
        ))}
        {sections.length === 0 && trimmed !== "" ? (
          <p className="library-panel__empty" role="status">
            No icons match “{trimmed}”. Try a shorter word.
          </p>
        ) : null}
      </div>
      <input
        key={svgInputKey}
        ref={svgInputRef}
        type="file"
        accept=".svg,image/svg+xml"
        className="library-panel__file-input"
        tabIndex={-1}
        aria-hidden="true"
        onChange={handleSvgChange}
      />
    </aside>
  );
}
