import { footprintCorners, worldToScreen, type Footprint, type ScreenPoint } from "../core/geometry";
import type { Calibration } from "../core/model";

/** Hairline draws every figure in a 400×320 frame (viewBox 0 0 400 320). */
const FRAME_W = 400;
const FRAME_H = 320;

export type Box = { left: number; top: number; width: number; height: number };

/** The footprint's bottom (nearest) corner, in unscaled canvas px. */
export function labelAnchor(f: Footprint): ScreenPoint {
  return worldToScreen({ x: f.tile.x + f.size.w, y: f.tile.y + f.size.h });
}

/**
 * The canvas-px box for a figure's 400×320 frame: width 400·scale·(w/2), the
 * frame's 5:4 ratio, and its bottom-centre on the footprint's bottom corner,
 * shifted by the calibration offset.
 */
export function figureBox(f: Footprint, cal: Calibration): Box {
  const width = FRAME_W * cal.scale * (f.size.w / 2);
  const height = (width * FRAME_H) / FRAME_W;
  const bottom = labelAnchor(f);
  return { left: bottom.sx - width / 2 + cal.dx, top: bottom.sy - height + cal.dy, width, height };
}

/** The footprint diamond's bounding box, and its corners (top, right, bottom, left) relative to it. */
export function hitDiamond(f: Footprint): Box & { points: string } {
  const corners = footprintCorners(f);
  const [top, right, bottom, left] = corners;
  const box = { left: left.sx, top: top.sy, width: right.sx - left.sx, height: bottom.sy - top.sy };
  const points = corners.map((p) => `${p.sx - box.left},${p.sy - box.top}`).join(" ");
  return { ...box, points };
}
