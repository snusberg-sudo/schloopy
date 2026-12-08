import type { Footprint } from "../core/geometry";
import { hitDiamond } from "./nodePlacement";
import "./FootprintDiamond.css";

export type FootprintDiamondProps = {
  footprint: Footprint;
  className: string;
  testId: string;
  ok?: boolean;
};

/** Projected isometric footprint diamond overlay (selection outline, move/drop ghost, zone preview). */
export function FootprintDiamond({ footprint, className, ok, testId }: FootprintDiamondProps) {
  const d = hitDiamond(footprint);
  return (
    <svg
      className={`footprint-diamond ${className}`}
      data-testid={testId}
      data-ok={ok}
      data-tile={`${footprint.tile.x},${footprint.tile.y}`}
      aria-hidden="true"
      style={{ left: d.left, top: d.top, width: d.width, height: d.height }}
      viewBox={`0 0 ${d.width} ${d.height}`}
    >
      <polygon points={d.points} />
    </svg>
  );
}
