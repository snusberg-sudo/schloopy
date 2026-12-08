import { canvasCentre } from "../canvas/canvasHost";
import { MAX_ZOOM, MIN_ZOOM, zoomAt } from "../canvas/viewMath";
import { useEditor } from "../store/editorStore";
import "./ZoomControl.css";

const ZOOM_STEP = 1.25;

/** Bottom-right zoom pill: − 100% +. Clicking the percentage resets zoom to 100% around the canvas centre. */
export function ZoomControl() {
  const view = useEditor((s) => s.view);
  const setView = useEditor((s) => s.setView);
  const pct = Math.round(view.zoom * 100);

  return (
    <div className="zoom-control" role="group" aria-label="Zoom controls">
      <button
        type="button"
        className="zoom-control__btn zoom-control__step"
        aria-label="Zoom out"
        disabled={view.zoom <= MIN_ZOOM}
        onClick={() => setView(zoomAt(view, canvasCentre(), 1 / ZOOM_STEP))}
      >
        −
      </button>
      <button
        type="button"
        className="zoom-control__btn zoom-control__pct"
        aria-label="Reset zoom"
        title="Reset zoom to 100%"
        onClick={() => setView(zoomAt(view, canvasCentre(), 1 / view.zoom))}
      >
        {pct}%
      </button>
      <button
        type="button"
        className="zoom-control__btn zoom-control__step"
        aria-label="Zoom in"
        disabled={view.zoom >= MAX_ZOOM}
        onClick={() => setView(zoomAt(view, canvasCentre(), ZOOM_STEP))}
      >
        +
      </button>
    </div>
  );
}
