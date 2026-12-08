import { describe, expect, it } from "vitest";
import { worldToScreen } from "../../core/geometry";
import { figureBox, hitDiamond, labelAnchor } from "../nodePlacement";

const cal = { scale: 0.75, dx: 0, dy: 0 };

describe("figureBox", () => {
  it("sizes a 2×2 at scale 0.75 to 300×240 with its bottom-centre on the footprint's bottom corner", () => {
    const box = figureBox({ tile: { x: 0, y: 0 }, size: { w: 2, h: 2 } }, cal);
    const bottom = worldToScreen({ x: 2, y: 2 });
    expect(box.width).toBe(300);
    expect(box.height).toBe(240);
    expect(box.left + box.width / 2).toBe(bottom.sx);
    expect(box.top + box.height).toBe(bottom.sy);
  });

  it("scales the frame with the footprint width and keeps the 5:4 ratio", () => {
    const box = figureBox({ tile: { x: 3, y: 1 }, size: { w: 4, h: 4 } }, { scale: 1, dx: 0, dy: 0 });
    const bottom = worldToScreen({ x: 7, y: 5 });
    expect(box.width).toBe(800);
    expect(box.height).toBe(640);
    expect(box.left + box.width / 2).toBe(bottom.sx);
    expect(box.top + box.height).toBe(bottom.sy);
  });

  it("adds the calibration offset", () => {
    const f = { tile: { x: 0, y: 0 }, size: { w: 2, h: 2 } };
    const plain = figureBox(f, cal);
    const shifted = figureBox(f, { scale: 0.75, dx: 5, dy: -7 });
    expect(shifted.left - plain.left).toBe(5);
    expect(shifted.top - plain.top).toBe(-7);
  });
});

describe("hitDiamond", () => {
  it("bounds the footprint's four corners and lists them relative to the box", () => {
    const d = hitDiamond({ tile: { x: 1, y: 0 }, size: { w: 2, h: 2 } });
    // Corners: top (1,0) -> (64,32), right (3,0) -> (192,96), bottom (3,2) -> (64,160), left (1,2) -> (-64,96).
    expect(d).toEqual({
      left: -64,
      top: 32,
      width: 256,
      height: 128,
      points: "128,0 256,64 128,128 0,64",
    });
  });
});

describe("labelAnchor", () => {
  it("is the footprint's bottom corner", () => {
    expect(labelAnchor({ tile: { x: 1, y: 0 }, size: { w: 2, h: 2 } })).toEqual(worldToScreen({ x: 3, y: 2 }));
  });
});
