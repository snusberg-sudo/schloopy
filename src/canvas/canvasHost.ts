/** The canvas element, registered by the Viewport so code outside it can measure it. */
let host: HTMLElement | null = null;

export function setCanvasHost(el: HTMLElement | null): void {
  host = el;
}

/** The canvas centre in viewport-relative client px (the space dropTile takes); the window's if no canvas is mounted. */
export function canvasCentre(): { x: number; y: number } {
  const rect = host?.getBoundingClientRect();
  return rect ? { x: rect.width / 2, y: rect.height / 2 } : { x: window.innerWidth / 2, y: window.innerHeight / 2 };
}

/** A pointer event's position relative to the canvas's top-left (client px), the space `clientToScreen` takes. */
export function canvasPoint(e: { clientX: number; clientY: number }): { x: number; y: number } {
  const rect = host?.getBoundingClientRect();
  return { x: e.clientX - (rect?.left ?? 0), y: e.clientY - (rect?.top ?? 0) };
}
