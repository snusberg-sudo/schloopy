import { TILE_H, TILE_W } from "../core/geometry";
import { useEditor } from "../store/editorStore";

const PATTERN_ID = "iso-grid";

/**
 * The isometric ground grid, drawn in screen space from the current view so it
 * covers whatever is visible at any pan and zoom. One pattern cell is TILE_W x TILE_H
 * (at zoom 1); its two diagonals join the tile corners into diamonds.
 */
export function GridLayer() {
  const { panX, panY, zoom } = useEditor((s) => s.view);
  const w = TILE_W * zoom;
  const h = TILE_H * zoom;
  return (
    <svg className="grid-layer" data-testid="grid" aria-hidden="true">
      <defs>
        <pattern
          id={PATTERN_ID}
          patternUnits="userSpaceOnUse"
          x={panX}
          y={panY}
          width={w}
          height={h}
        >
          <path className="grid-layer__line" d={`M0 0L${w} ${h}M${w} 0L0 ${h}`} />
        </pattern>
      </defs>
      <rect width="100%" height="100%" fill={`url(#${PATTERN_ID})`} />
    </svg>
  );
}
