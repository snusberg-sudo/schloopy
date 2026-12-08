import { afterEach, describe, expect, it } from "vitest";
import { canvasCentre, setCanvasHost } from "../canvasHost";

afterEach(() => setCanvasHost(null));

describe("canvasCentre", () => {
  it("is the centre of the registered canvas element, not of the window", () => {
    const el = document.createElement("div");
    el.getBoundingClientRect = () => ({ width: 600, height: 300 }) as DOMRect;
    setCanvasHost(el);
    expect(canvasCentre()).toEqual({ x: 300, y: 150 });
  });

  it("falls back to the window when no canvas is mounted", () => {
    expect(canvasCentre()).toEqual({ x: window.innerWidth / 2, y: window.innerHeight / 2 });
  });
});
