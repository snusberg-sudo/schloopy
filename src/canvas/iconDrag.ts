import { create } from "zustand";
import type { Tile } from "../core/geometry";

/** MIME type carrying the dragged icon's id. */
export const ICON_DRAG_TYPE = "application/x-schloopy-icon";

type IconDragState = {
  /** The icon being dragged from the library; dragover cannot read dataTransfer, so it is kept here. */
  iconId: string | null;
  /** The tile the dragged footprint would land on, while the pointer is over the canvas. */
  tile: Tile | null;
  start(iconId: string): void;
  hover(tile: Tile | null): void;
  end(): void;
};

export const useIconDrag = create<IconDragState>()((set, get) => ({
  iconId: null,
  tile: null,
  start: (iconId) => set({ iconId, tile: null }),
  hover: (tile) => {
    const prev = get().tile;
    if (prev?.x === tile?.x && prev?.y === tile?.y) return;
    set({ tile });
  },
  end: () => set({ iconId: null, tile: null }),
}));
